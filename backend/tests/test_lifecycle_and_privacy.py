import re
from datetime import datetime, timedelta, timezone
from uuid import UUID

import pytest
from sqlalchemy import func, select, update

from app.models import (
    Draw,
    Event,
    EventAlert,
    EventOrganizer,
    NotificationOutbox,
    Participant,
    SecretQuestion,
    User,
)


async def _register_verified_user(client, db_session, email: str, name: str = "Tiago"):
    r = await client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "Password123!"},
    )
    assert r.status_code == 201
    token = r.json()["access_token"]

    # Extract 6-digit email OTP from outbox
    ob = await db_session.scalar(
        select(NotificationOutbox)
        .where(NotificationOutbox.recipient == email.lower())
        .order_by(NotificationOutbox.created_at.desc())
    )
    assert ob is not None
    m = re.search(r"\b(\d{6})\b", ob.body_text)
    assert m is not None
    vr = await client.post(
        "/api/auth/verify-email",
        headers={"Authorization": f"Bearer {token}"},
        json={"code": m.group(1)},
    )
    assert vr.status_code == 200
    assert vr.json()["email_verified"] is True
    return token


async def test_open_registration_deadline_and_privacy_isolation(client, db_session):
    token = await _register_verified_user(client, db_session, "org1@curio.ia.br")
    now = datetime.now(timezone.utc)

    # Reject closes_at >= event_at
    bad = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Natal Trabalho",
            "category": "SERVICO",
            "event_at": (now + timedelta(days=5)).isoformat(),
            "registration_mode": "OPEN_REGISTRATION",
            "registration_closes_at": (now + timedelta(days=6)).isoformat(),
            "include_organizer_as_participant": True,
        },
    )
    assert bad.status_code == 422

    # Valid open registration event
    good = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Natal Trabalho",
            "location": "Chácara da Família",
            "description": "Confraternização",
            "category": "SERVICO",
            "price_min_cents": 5000,
            "price_max_cents": 10000,
            "event_at": (now + timedelta(days=5)).isoformat(),
            "registration_mode": "OPEN_REGISTRATION",
            "registration_closes_at": (now + timedelta(days=2)).isoformat(),
            "include_organizer_as_participant": True,
            "organizer_gift_hints": "Gosto de café especial",
        },
    )
    assert good.status_code == 201
    ev = good.json()
    ev_code = ev["code"]
    ev_id = ev["id"]
    assert ev["location"] == "Chácara da Família"

    # Self-register 3 more people
    codes = []
    for idx, pname in enumerate(["Ana", "Bruno", "Carla"], start=1):
        reg = await client.post(
            f"/api/public/events/{ev_code}/register",
            json={
                "display_name": pname,
                "email": f"{pname.lower()}@example.com",
                "gift_hints": f"Dica secreta de {pname}",
                "wishlist_items": [{"title": f"Livro {idx}", "url": "https://example.com/livro"}],
                "avoid_gifts": "Sem canecas",
            },
        )
        assert reg.status_code == 201
        codes.append((pname, reg.json()["access_code"]))

    # Reject javascript: URL XSS
    xss_reg = await client.post(
        f"/api/public/events/{ev_code}/register",
        json={
            "display_name": "Evil",
            "email": "evil@example.com",
            "wishlist_items": [{"title": "XSS", "url": "javascript:alert(1)"}],
        },
    )
    assert xss_reg.status_code == 422

    # Public endpoint before +7d MUST NOT expose hints, emails, codes, or draws
    pub = await client.get(f"/api/public/events/{ev_code}")
    assert pub.status_code == 200
    pub_json = pub.json()
    assert pub_json["location"] == "Chácara da Família"
    assert pub_json["is_public_revealed"] is False
    assert pub_json["public_reveal"] is None
    assert "Dica secreta" not in pub.text
    assert "ana@example.com" not in pub.text

    ics_res = await client.get(f"/api/public/events/{ev_code}/calendar.ics")
    assert ics_res.status_code == 200
    assert "LOCATION:Chácara da Família" in ics_res.text

    # Lock and open draw (N=4)
    lock_resp = await client.post(
        f"/api/events/{ev_id}/lock-and-open-draw",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert lock_resp.status_code == 200
    assert lock_resp.json()["status"] == "DRAWING"

    # Self-registration after lock must fail
    late_reg = await client.post(
        f"/api/public/events/{ev_code}/register",
        json={"display_name": "Atrasado", "email": "late@example.com"},
    )
    assert late_reg.status_code == 409

    # Unique code authenticates participant directly (no separate PIN step)
    bad_acc = await client.post(
        "/api/participants/access",
        json={"event_code": ev_code, "access_code": "XXXX"},
    )
    assert bad_acc.status_code == 401

    ana_code = codes[0][1]
    acc = await client.post(
        "/api/participants/access",
        json={"event_code": ev_code, "access_code": ana_code},
    )
    assert acc.status_code == 200
    assert acc.json()["step"] == "AUTHENTICATED"
    ana_token = acc.json()["participant_token"]
    assert ana_token

    ana_me = await client.get(
        f"/api/participants/me?event_code={ev_code}",
        headers={"X-Participant-Token": ana_token},
    )
    assert ana_me.status_code == 200
    assert ana_me.json()["event_location"] == "Chácara da Família"

    draw_res = await client.post(
        "/api/participants/me/draw",
        headers={"X-Participant-Token": ana_token},
    )
    assert draw_res.status_code == 200
    assert "no-store" in draw_res.headers.get("cache-control", "")
    receiver_name = draw_res.json()["receiver_name"]
    assert receiver_name != "Ana"

    # Ask an anonymous question via Correio Secreto
    ask_res = await client.post(
        "/api/participants/me/secret-mail/ask",
        headers={"X-Participant-Token": ana_token},
        json={"question_text": "Você prefere chocolate amargo ou ao leite?"},
    )
    assert ask_res.status_code == 201

    # Organizer forces remaining draws
    force_res = await client.post(
        f"/api/events/{ev_id}/force-draw-all",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert force_res.status_code == 200
    assert force_res.json()["status"] == "DRAWN_COMPLETE"

    # Fast-forward public_reveal_at to the past (+7 days passed)
    past = datetime.now(timezone.utc) - timedelta(hours=1)
    await db_session.execute(
        update(Event)
        .where(Event.id == ev_id)
        .values(
            registration_closes_at=past - timedelta(days=10),
            event_at=past - timedelta(days=7),
            public_reveal_at=past,
        )
    )
    await db_session.commit()

    # Participant codes MUST return 410 Gone after +7 days
    expired_access = await client.post(
        "/api/participants/access",
        json={"event_code": ev_code, "access_code": ana_code},
    )
    assert expired_access.status_code == 410

    # Public endpoint NOW reveals complete cycle + wishlists, WITHOUT emails/phones/secret_questions!
    pub_after = await client.get(f"/api/public/events/{ev_code}")
    assert pub_after.status_code == 200
    assert "noindex" in pub_after.headers.get("x-robots-tag", "")
    pa = pub_after.json()
    assert pa["is_public_revealed"] is True
    assert pa["public_reveal"]["is_complete"] is True
    assert len(pa["public_reveal"]["entries"]) == 4
    assert "ana@example.com" not in pub_after.text
    assert "chocolate amargo" not in pub_after.text


async def test_organizer_pin_generate_forgot_code_party_and_account_deletion(client, db_session):
    token = await _register_verified_user(client, db_session, "org2@curio.ia.br", name="Maria")
    now = datetime.now(timezone.utc)

    ev_res = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Família Braga",
            "category": "FAMILIA",
            "event_at": (now + timedelta(days=10)).isoformat(),
            "registration_mode": "CLOSED_LIST",
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "João", "email": "joao@example.com"},
                {"display_name": "Paula", "phone": "61999990001"},
                {"display_name": "Lucas", "phone": "61999990002"},
            ],
        },
    )
    assert ev_res.status_code == 201
    ev = ev_res.json()
    ev_id = ev["id"]
    ev_code = ev["code"]
    joao = next(p for p in ev["participants"] if p["display_name"] == "João")

    # Generate random PIN for João
    gen = await client.post(
        f"/api/events/{ev_id}/participants/{joao['id']}/pin",
        headers={"Authorization": f"Bearer {token}"},
        json={"mode": "GENERATE", "notify_participant": True},
    )
    assert gen.status_code == 200
    assert re.fullmatch(r"\d{4}", gen.json()["generated_pin"])

    # Forgot code returns generic 200 and enqueues email
    fc = await client.post(
        "/api/participants/forgot-code",
        json={"event_code": ev_code, "contact": "joao@example.com"},
    )
    assert fc.status_code == 200

    # Force draw all & test spoiler-free Party Mode
    await client.post(f"/api/events/{ev_id}/force-draw-all", headers={"Authorization": f"Bearer {token}"})
    pstart = await client.post(f"/api/events/{ev_id}/party/start", headers={"Authorization": f"Bearer {token}"})
    assert pstart.status_code == 200
    assert pstart.json()["started"] is True
    starter_id = pstart.json()["starter_participant_id"]
    assert len(pstart.json()["visited_participant_ids"]) == 1
    for part in ev["participants"]:
        if part["id"] != starter_id:
            await client.post(
                f"/api/events/{ev_id}/party/mark",
                headers={"Authorization": f"Bearer {token}"},
                json={"participant_id": part["id"]},
            )
    pstate = await client.get(f"/api/events/{ev_id}/party", headers={"Authorization": f"Bearer {token}"})
    assert pstate.json()["completed"] is True

    # Delete organizer account preserves draws in DB without error
    del_res = await client.request(
        "DELETE",
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"password": "Password123!"},
    )
    assert del_res.status_code == 200


async def test_password_reset_flow_and_security(client, db_session):
    await _register_verified_user(client, db_session, "resetuser@curio.ia.br", name="Ana Reset")

    # Unknown email still returns generic 200 and enqueues nothing
    unknown = await client.post("/api/auth/forgot-password", json={"email": "ninguem@curio.ia.br"})
    assert unknown.status_code == 200
    none_ob = await db_session.scalar(
        select(NotificationOutbox).where(NotificationOutbox.recipient == "ninguem@curio.ia.br")
    )
    assert none_ob is None

    # Valid email enqueues priority 1 email with 6-digit code
    fp = await client.post("/api/auth/forgot-password", json={"email": "resetuser@curio.ia.br"})
    assert fp.status_code == 200
    ob = await db_session.scalar(
        select(NotificationOutbox)
        .where(
            NotificationOutbox.recipient == "resetuser@curio.ia.br",
            NotificationOutbox.subject == "[Adivinha?] Código para redefinir sua senha",
        )
        .order_by(NotificationOutbox.created_at.desc())
    )
    assert ob is not None
    assert ob.priority == 1
    m = re.search(r"\b(\d{6})\b", ob.body_text)
    assert m is not None
    original_code = m.group(1)
    wrong_code = "000000" if original_code != "000000" else "999999"

    # 5 wrong attempts invalidate the code
    for _ in range(5):
        bad = await client.post(
            "/api/auth/reset-password",
            json={"email": "resetuser@curio.ia.br", "code": wrong_code, "new_password": "NewPassword123!"},
        )
        assert bad.status_code == 400

    # Original code is now invalidated as well
    expired = await client.post(
        "/api/auth/reset-password",
        json={"email": "resetuser@curio.ia.br", "code": original_code, "new_password": "NewPassword123!"},
    )
    assert expired.status_code == 400

    # Bypass 60s cooldown and request a fresh code
    await db_session.execute(
        update(User)
        .where(User.email == "resetuser@curio.ia.br")
        .values(password_reset_last_sent_at=datetime.now(timezone.utc) - timedelta(minutes=2))
    )
    await db_session.commit()

    fp2 = await client.post("/api/auth/forgot-password", json={"email": "resetuser@curio.ia.br"})
    assert fp2.status_code == 200
    ob2 = await db_session.scalar(
        select(NotificationOutbox)
        .where(
            NotificationOutbox.recipient == "resetuser@curio.ia.br",
            NotificationOutbox.subject == "[Adivinha?] Código para redefinir sua senha",
            NotificationOutbox.id != ob.id,
        )
        .order_by(NotificationOutbox.created_at.desc())
    )
    assert ob2 is not None
    m2 = re.search(r"\b(\d{6})\b", ob2.body_text)
    assert m2 is not None
    fresh_code = m2.group(1)

    ok_reset = await client.post(
        "/api/auth/reset-password",
        json={"email": "resetuser@curio.ia.br", "code": fresh_code, "new_password": "NewPassword123!"},
    )
    assert ok_reset.status_code == 200

    # Old password fails, new password succeeds, code cannot be reused
    old_login = await client.post(
        "/api/auth/login",
        json={"email": "resetuser@curio.ia.br", "password": "Password123!"},
    )
    assert old_login.status_code == 401

    new_login = await client.post(
        "/api/auth/login",
        json={"email": "resetuser@curio.ia.br", "password": "NewPassword123!"},
    )
    assert new_login.status_code == 200

    reuse = await client.post(
        "/api/auth/reset-password",
        json={"email": "resetuser@curio.ia.br", "code": fresh_code, "new_password": "AnotherPass123!"},
    )
    assert reuse.status_code == 400


async def test_remember_me_and_session_refresh(client, db_session):
    await _register_verified_user(client, db_session, "remember@curio.ia.br", name="Carlos")

    # 1) Login with remember_me=True -> persistent cookies with Max-Age, preserved on refresh
    login_persist = await client.post(
        "/api/auth/login",
        json={"email": "remember@curio.ia.br", "password": "Password123!", "remember_me": True},
    )
    assert login_persist.status_code == 200
    cookies_persist = [c for c in login_persist.headers.get_list("set-cookie") if "advinha_" in c]
    assert len(cookies_persist) == 2
    assert all("max-age=" in c.lower() for c in cookies_persist)

    ref_persist = await client.post(
        "/api/auth/refresh",
        json={"refresh_token": login_persist.json()["refresh_token"]},
    )
    assert ref_persist.status_code == 200
    cookies_ref_persist = [c for c in ref_persist.headers.get_list("set-cookie") if "advinha_" in c]
    assert len(cookies_ref_persist) == 2
    assert all("max-age=" in c.lower() for c in cookies_ref_persist)

    # 2) Login with remember_me=False -> session cookies without Max-Age, preserved on refresh
    login_session = await client.post(
        "/api/auth/login",
        json={"email": "remember@curio.ia.br", "password": "Password123!", "remember_me": False},
    )
    assert login_session.status_code == 200
    cookies_session = [c for c in login_session.headers.get_list("set-cookie") if "advinha_" in c]
    assert len(cookies_session) == 2
    assert all("max-age=" not in c.lower() for c in cookies_session)

    ref_session = await client.post(
        "/api/auth/refresh",
        json={"refresh_token": login_session.json()["refresh_token"]},
    )
    assert ref_session.status_code == 200
    cookies_ref_session = [c for c in ref_session.headers.get_list("set-cookie") if "advinha_" in c]
    assert len(cookies_ref_session) == 2
    assert all("max-age=" not in c.lower() for c in cookies_ref_session)

    # 3) Participant remember_me=False & participant logout
    now = datetime.now(timezone.utc)
    ev_res = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {login_persist.json()['access_token']}"},
        json={
            "title": "Festa Remember",
            "category": "AMIGOS",
            "event_at": (now + timedelta(days=5)).isoformat(),
            "registration_mode": "CLOSED_LIST",
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "P1", "email": "p1@example.com"},
                {"display_name": "P2", "email": "p2@example.com"},
                {"display_name": "P3", "email": "p3@example.com"},
            ],
        },
    )
    assert ev_res.status_code == 201
    ev = ev_res.json()
    p1 = next(p for p in ev["participants"] if p["display_name"] == "P1")

    acc = await client.post(
        "/api/participants/access",
        json={"event_code": ev["code"], "access_code": p1["access_code"], "remember_me": False},
    )
    assert acc.status_code == 200
    assert acc.json()["step"] == "AUTHENTICATED"
    part_cookies = [c for c in acc.headers.get_list("set-cookie") if "advinha_participant" in c]
    assert len(part_cookies) == 1
    assert "max-age=" not in part_cookies[0].lower()

    part_logout = await client.post("/api/participants/logout")
    assert part_logout.status_code == 200


async def test_event_co_organizer_role_rules(client, db_session):
    creator_token = await _register_verified_user(client, db_session, "criador@curio.ia.br", name="Criador")
    co_token = await _register_verified_user(client, db_session, "coorg@curio.ia.br", name="CoOrg")
    third_token = await _register_verified_user(client, db_session, "terceiro@curio.ia.br", name="Terceiro")
    now = datetime.now(timezone.utc)

    ev_res = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {creator_token}"},
        json={
            "title": "Natal Co-Organizadores",
            "category": "FAMILIA",
            "event_at": (now + timedelta(days=8)).isoformat(),
            "registration_mode": "CLOSED_LIST",
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "CoOrg", "email": "coorg@curio.ia.br"},
                {"display_name": "Terceiro", "email": "terceiro@curio.ia.br"},
                {"display_name": "SemConta", "phone": "61998887766"},
            ],
        },
    )
    assert ev_res.status_code == 201
    ev = ev_res.json()
    ev_id = ev["id"]

    by_name = {p["display_name"]: p for p in ev["participants"]}
    creator_p = by_name["Criador"]
    co_p = by_name["CoOrg"]
    third_p = by_name["Terceiro"]
    no_acct_p = by_name["SemConta"]

    assert creator_p["has_user_account"] is True
    assert creator_p["is_organizer"] is True
    assert creator_p["is_event_creator"] is True
    assert co_p["has_user_account"] is True
    assert co_p["is_organizer"] is False
    assert no_acct_p["has_user_account"] is False
    assert no_acct_p["is_organizer"] is False

    # Regular participant (not organizer yet) gets 403 trying to grant organizer
    non_org_try = await client.put(
        f"/api/events/{ev_id}/participants/{third_p['id']}/organizer",
        headers={"Authorization": f"Bearer {co_token}"},
        json={"is_organizer": True},
    )
    assert non_org_try.status_code == 403

    # Organizer cannot promote participant without registered user account -> 409
    no_acct_try = await client.put(
        f"/api/events/{ev_id}/participants/{no_acct_p['id']}/organizer",
        headers={"Authorization": f"Bearer {creator_token}"},
        json={"is_organizer": True},
    )
    assert no_acct_try.status_code == 409

    # Creator promotes CoOrg -> 200, email notification enqueued
    promote_co = await client.put(
        f"/api/events/{ev_id}/participants/{co_p['id']}/organizer",
        headers={"Authorization": f"Bearer {creator_token}"},
        json={"is_organizer": True},
    )
    assert promote_co.status_code == 200
    assert promote_co.json()["is_organizer"] is True
    assert promote_co.json()["is_event_creator"] is False

    org_mail = await db_session.scalar(
        select(NotificationOutbox).where(
            NotificationOutbox.event_id == ev["id"],
            NotificationOutbox.recipient == "coorg@curio.ia.br",
        )
    )
    assert org_mail is not None
    assert "organizador" in (org_mail.subject or "").lower()

    # Co-organizer sees event with is_organizer=True, sees participant list, edits event, promotes 3rd registered user
    co_list = await client.get("/api/events", headers={"Authorization": f"Bearer {co_token}"})
    assert co_list.status_code == 200
    co_ev_item = next(e for e in co_list.json() if e["id"] == ev_id)
    assert co_ev_item["is_organizer"] is True

    co_detail = await client.get(f"/api/events/{ev_id}", headers={"Authorization": f"Bearer {co_token}"})
    assert co_detail.status_code == 200
    assert co_detail.json()["is_organizer"] is True
    assert co_detail.json()["participants"] is not None

    co_edit = await client.patch(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {co_token}"},
        json={"description": "Editado pelo co-organizador"},
    )
    assert co_edit.status_code == 200
    assert co_edit.json()["description"] == "Editado pelo co-organizador"

    promote_third = await client.put(
        f"/api/events/{ev_id}/participants/{third_p['id']}/organizer",
        headers={"Authorization": f"Bearer {co_token}"},
        json={"is_organizer": True},
    )
    assert promote_third.status_code == 200
    assert promote_third.json()["is_organizer"] is True

    # Nobody can revoke the original event creator -> 409
    revoke_creator = await client.put(
        f"/api/events/{ev_id}/participants/{creator_p['id']}/organizer",
        headers={"Authorization": f"Bearer {co_token}"},
        json={"is_organizer": False},
    )
    assert revoke_creator.status_code == 409

    # Creator revokes CoOrg -> loses admin access immediately (403 on organizer endpoint)
    revoke_co = await client.put(
        f"/api/events/{ev_id}/participants/{co_p['id']}/organizer",
        headers={"Authorization": f"Bearer {creator_token}"},
        json={"is_organizer": False},
    )
    assert revoke_co.status_code == 200
    assert revoke_co.json()["is_organizer"] is False

    co_denied = await client.patch(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {co_token}"},
        json={"description": "Não deveria conseguir"},
    )
    assert co_denied.status_code == 403

    # Cleanup unused token variable check
    assert third_token


@pytest.mark.asyncio
async def test_public_event_recognizes_logged_in_participant_and_forgot_code(client, db_session):
    org_token = await _register_verified_user(
        client, db_session, "org.public.check@example.com", "Organizador"
    )
    now = datetime.now(timezone.utc)

    created = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {org_token}"},
        json={
            "title": "Família Aberta",
            "category": "FAMILIA",
            "event_at": (now + timedelta(days=10)).isoformat(),
            "registration_mode": "OPEN_REGISTRATION",
            "registration_closes_at": (now + timedelta(days=5)).isoformat(),
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "Convidado", "email": "Convidado.Logado@example.com"},
            ],
        },
    )
    assert created.status_code == 201
    ev = created.json()
    ev_id = ev["id"]
    ev_code = ev["code"]
    guest_part = next(p for p in ev["participants"] if p["display_name"] == "Convidado")

    # 1. Anonymous view must not flag viewer as participant or organizer
    client.cookies.clear()
    anon_pub = await client.get(f"/api/public/events/{ev_code}")
    assert anon_pub.status_code == 200
    assert anon_pub.json()["is_viewer_organizer"] is False
    assert anon_pub.json()["is_viewer_participant"] is False
    assert anon_pub.json()["viewer_event_id"] is None

    # 2. Organizer view detects both organizer and participant flags
    org_pub = await client.get(
        f"/api/public/events/{ev_code}",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert org_pub.status_code == 200
    assert org_pub.json()["is_viewer_organizer"] is True
    assert org_pub.json()["is_viewer_participant"] is True
    assert org_pub.json()["viewer_event_id"] == ev_id

    # 3. Verified user who was already added by email gets auto-linked on public event load
    guest_token = await _register_verified_user(
        client, db_session, "convidado.logado@example.com", "Convidado"
    )
    client.cookies.clear()
    guest_pub = await client.get(
        f"/api/public/events/{ev_code}",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert guest_pub.status_code == 200
    assert guest_pub.json()["is_viewer_participant"] is True
    assert guest_pub.json()["is_viewer_organizer"] is False
    assert guest_pub.json()["viewer_event_id"] is None

    # Direct portal access without 4-digit PIN header works via logged-in account
    guest_me = await client.get(
        f"/api/participants/me?event_code={ev_code}",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert guest_me.status_code == 200
    assert guest_me.json()["display_name"] == "Convidado"

    # 4. Logged-in user registering via public_self_register (even unverified) is linked right away
    unverified_res = await client.post(
        "/api/auth/register",
        json={
            "name": "Auto Reg",
            "email": "autoreg.unverified@example.com",
            "password": "Password123!",
        },
    )
    assert unverified_res.status_code == 201
    unverified_token = unverified_res.json()["access_token"]
    client.cookies.clear()

    self_reg = await client.post(
        f"/api/public/events/{ev_code}/register",
        headers={"Authorization": f"Bearer {unverified_token}"},
        json={"display_name": "Auto Reg", "email": "autoreg.unverified@example.com"},
    )
    assert self_reg.status_code == 201

    dup_reg = await client.post(
        f"/api/public/events/{ev_code}/register",
        headers={"Authorization": f"Bearer {unverified_token}"},
        json={"display_name": "Auto Reg", "email": "autoreg.unverified@example.com"},
    )
    assert dup_reg.status_code == 409

    client.cookies.clear()
    self_pub = await client.get(
        f"/api/public/events/{ev_code}",
        headers={"Authorization": f"Bearer {unverified_token}"},
    )
    assert self_pub.status_code == 200
    assert self_pub.json()["is_viewer_participant"] is True

    self_me = await client.get(
        f"/api/participants/me?event_code={ev_code}",
        headers={"Authorization": f"Bearer {unverified_token}"},
    )
    assert self_me.status_code == 200
    assert self_me.json()["display_name"] == "Auto Reg"

    # 5. Forgot-code matches email case-insensitively and allows rapid resends with 'forgot' copy
    client.cookies.clear()
    for _ in range(2):
        res = await client.post(
            "/api/participants/forgot-code",
            json={"event_code": ev_code, "contact": "CONVIDADO.LOGADO@EXAMPLE.COM"},
        )
        assert res.status_code == 200

    db_session.expire_all()
    ev_row = await db_session.scalar(select(Event).where(Event.code == ev_code))
    assert ev_row is not None
    forgot_rows = (
        await db_session.scalars(
            select(NotificationOutbox)
            .where(
                NotificationOutbox.event_id == ev_row.id,
                NotificationOutbox.channel == "email",
                NotificationOutbox.idempotency_key.like("%:forgot:%"),
            )
            .order_by(NotificationOutbox.created_at.asc())
        )
    ).all()
    assert len(forgot_rows) == 2
    for row in forgot_rows:
        assert "solic" in row.body_text.lower()
        assert guest_part["access_code"] in row.body_text


@pytest.mark.asyncio
async def test_delete_participant_before_draw_and_optional_contact(client, db_session):
    org_token = await _register_verified_user(
        client, db_session, "org.opt.contact@example.com", "Organizador"
    )
    now = datetime.now(timezone.utc)

    # Organizer creates event with participant who has neither email nor phone
    created = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {org_token}"},
        json={
            "title": "Família Sem Contato",
            "category": "FAMILIA",
            "event_at": (now + timedelta(days=10)).isoformat(),
            "registration_mode": "OPEN_REGISTRATION",
            "registration_closes_at": (now + timedelta(days=5)).isoformat(),
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "Ana", "email": "ana.opt@example.com"},
                {"display_name": "Vovó Maria"},
            ],
        },
    )
    assert created.status_code == 201
    ev = created.json()
    ev_id = ev["id"]
    ev_code = ev["code"]
    vovo = next(p for p in ev["participants"] if p["display_name"] == "Vovó Maria")
    assert vovo["email"] is None
    assert vovo["phone_e164"] is None

    # Anonymous self-registration with only display_name (no email, no phone)
    client.cookies.clear()
    self_reg = await client.post(
        f"/api/public/events/{ev_code}/register",
        json={"display_name": "Tio João"},
    )
    assert self_reg.status_code == 201
    tio_code = self_reg.json()["access_code"]
    assert len(tio_code) == 4

    # Access with just event_code + 4-digit unique code works without email/phone or separate PIN
    acc = await client.post(
        "/api/participants/access",
        json={"event_code": ev_code, "access_code": tio_code},
    )
    assert acc.status_code == 200
    assert acc.json()["step"] == "AUTHENTICATED"
    tio_token = acc.json()["participant_token"]

    me_res = await client.get(
        f"/api/participants/me?event_code={ev_code}",
        headers={"X-Participant-Token": tio_token},
    )
    assert me_res.status_code == 200
    assert me_res.json()["display_name"] == "Tio João"

    patch_loc = await client.patch(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {org_token}"},
        json={"location": "Sítio do Vovô"},
    )
    assert patch_loc.status_code == 200
    assert patch_loc.json()["location"] == "Sítio do Vovô"

    # Organizer locks list to DRAWING (drawn_count == 0)
    client.cookies.clear()
    lock1 = await client.post(
        f"/api/events/{ev_id}/lock-and-open-draw",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert lock1.status_code == 200
    assert lock1.json()["status"] == "DRAWING"
    assert lock1.json()["drawn_count"] == 0

    # Deleting a participant BEFORE any draw is allowed and reverts DRAWING -> OPEN_REGISTRATION if < 4 remain
    del_ok = await client.delete(
        f"/api/events/{ev_id}/participants/{vovo['id']}",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert del_ok.status_code == 200

    after_del = await client.get(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert after_del.status_code == 200
    assert after_del.json()["participant_count"] == 3
    assert after_del.json()["status"] == "OPEN_REGISTRATION"

    # Organizer adds replacement 4th participant with no contact and locks draw again
    add_res = await client.post(
        f"/api/events/{ev_id}/participants",
        headers={"Authorization": f"Bearer {org_token}"},
        json={"display_name": "Primo Leo"},
    )
    assert add_res.status_code == 201
    primo_id = add_res.json()["id"]
    assert add_res.json()["email"] is None
    assert add_res.json()["phone_e164"] is None

    lock2 = await client.post(
        f"/api/events/{ev_id}/lock-and-open-draw",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert lock2.status_code == 200
    assert lock2.json()["status"] == "DRAWING"

    # Once 1 participant actually draws, deletion is blocked with 409
    draw_res = await client.post(
        "/api/participants/me/draw",
        headers={"X-Participant-Token": tio_token},
    )
    assert draw_res.status_code == 200

    del_blocked = await client.delete(
        f"/api/events/{ev_id}/participants/{primo_id}",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert del_blocked.status_code == 409


@pytest.mark.asyncio
async def test_delete_event_creator_only_and_cascade(client, db_session):
    creator_token = await _register_verified_user(
        client, db_session, "creator.del@example.com", "Criador Evento"
    )
    coorg_token = await _register_verified_user(
        client, db_session, "coorg.del@example.com", "Co Organizador"
    )
    stranger_token = await _register_verified_user(
        client, db_session, "stranger.del@example.com", "Terceiro"
    )
    now = datetime.now(timezone.utc)

    created = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {creator_token}"},
        json={
            "title": "Evento Para Excluir",
            "category": "AMIGOS",
            "event_at": (now + timedelta(days=10)).isoformat(),
            "registration_mode": "CLOSED_LIST",
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "Co Organizador", "email": "coorg.del@example.com"},
                {"display_name": "Participante 3", "email": "p3.del@example.com"},
                {"display_name": "Participante 4"},
            ],
            "alerts": [
                {
                    "title": "Lembrete Teste",
                    "message": "Lembrete de véspera",
                    "scheduled_for": (now + timedelta(days=9)).isoformat(),
                    "channels": ["email"],
                }
            ],
        },
    )
    assert created.status_code == 201
    ev = created.json()
    ev_id = ev["id"]
    ev_code = ev["code"]
    coorg_part = next(p for p in ev["participants"] if p["email"] == "coorg.del@example.com")

    # Promote participant to co-organizer
    prom = await client.put(
        f"/api/events/{ev_id}/participants/{coorg_part['id']}/organizer",
        headers={"Authorization": f"Bearer {creator_token}"},
        json={"is_organizer": True},
    )
    assert prom.status_code == 200
    assert prom.json()["is_organizer"] is True

    # Force draw (creates Draw + NotificationOutbox rows)
    forced = await client.post(
        f"/api/events/{ev_id}/force-draw-all",
        headers={"Authorization": f"Bearer {creator_token}"},
    )
    assert forced.status_code == 200
    assert forced.json()["drawn_count"] == 4

    # Participant creates a SecretQuestion row
    client.cookies.clear()
    asked = await client.post(
        f"/api/participants/me/secret-mail/ask?event_code={ev_code}",
        headers={"Authorization": f"Bearer {coorg_token}"},
        json={"question_text": "Você prefere livros ou doces?"},
    )
    assert asked.status_code == 201

    # Creator sees is_event_creator=True; co-organizer sees is_event_creator=False & is_organizer=True
    creator_view = await client.get(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {creator_token}"},
    )
    assert creator_view.status_code == 200
    assert creator_view.json()["is_event_creator"] is True
    assert creator_view.json()["is_organizer"] is True

    coorg_view = await client.get(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {coorg_token}"},
    )
    assert coorg_view.status_code == 200
    assert coorg_view.json()["is_event_creator"] is False
    assert coorg_view.json()["is_organizer"] is True

    # Stranger cannot delete (403)
    client.cookies.clear()
    stranger_del = await client.delete(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {stranger_token}"},
    )
    assert stranger_del.status_code == 403

    # Co-organizer cannot delete (403) and event remains accessible
    coorg_del = await client.delete(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {coorg_token}"},
    )
    assert coorg_del.status_code == 403
    still_exists = await client.get(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {creator_token}"},
    )
    assert still_exists.status_code == 200

    # Creator can permanently delete event and cascade children
    creator_del = await client.delete(
        f"/api/events/{ev_id}",
        headers={"Authorization": f"Bearer {creator_token}"},
    )
    assert creator_del.status_code == 200

    assert (
        await client.get(
            f"/api/events/{ev_id}",
            headers={"Authorization": f"Bearer {creator_token}"},
        )
    ).status_code == 404
    assert (await client.get(f"/api/public/events/{ev_code}")).status_code == 404

    ev_uuid = UUID(ev_id)
    assert (await db_session.scalar(select(func.count(Event.id)).where(Event.id == ev_uuid))) == 0
    assert (
        await db_session.scalar(select(func.count(Participant.id)).where(Participant.event_id == ev_uuid))
    ) == 0
    assert (
        await db_session.scalar(select(func.count(Draw.id)).where(Draw.event_id == ev_uuid))
    ) == 0
    assert (
        await db_session.scalar(
            select(func.count(SecretQuestion.id)).where(SecretQuestion.event_id == ev_uuid)
        )
    ) == 0
    assert (
        await db_session.scalar(select(func.count(EventAlert.id)).where(EventAlert.event_id == ev_uuid))
    ) == 0
    assert (
        await db_session.scalar(
            select(func.count(EventOrganizer.user_id)).where(EventOrganizer.event_id == ev_uuid)
        )
    ) == 0
    assert (
        await db_session.scalar(
            select(func.count(NotificationOutbox.id)).where(NotificationOutbox.event_id == ev_uuid)
        )
    ) == 0


