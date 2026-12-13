<p align="center">
  <img src="mobile/play-store-assets/feature-graphic-1024x500.png" alt="Adivinha? — Amigo Oculto" width="100%" />
</p>

# Adivinha? — Amigo Oculto

Aplicação web e mobile (React + Capacitor + FastAPI + PostgreSQL) para organizar **amigos ocultos** da família, de amigos ou do trabalho **sem burocracia**.

🌐 **Instância oficial:** [adivinha.curio.ia.br](https://adivinha.curio.ia.br)

---

## Principais Recursos

- **Ciclo único garantido (mínimo de 4 participantes):** o sorteio nunca fecha em subciclos ou duplas isoladas — da primeira à última revelação, todos formam um único ciclo hamiltoniano fechado.
- **Imutabilidade garantida no PostgreSQL:** gatilhos no banco de dados impedem alterações ou exclusões manuais em sorteios já realizados (`trg_draws_immutable`), liberando remoção em cascata apenas quando o próprio criador exclui o evento inteiro.
- **Duas formas de organizar:**
  - **Lista fechada:** o organizador cadastra os participantes previamente.
  - **Inscrições abertas:** compartilhe link ou código de 4 dígitos para os convidados entrarem até a data e hora limite configuradas.
- **Participação acessível até para quem não tem e-mail ou telefone:** cada participante pode criar conta ou participar sem cadastro usando apenas o código do evento + seu código único de 4 dígitos (ideal para crianças e idosos).
- **Gestão completa do evento:** definição e edição de **local do evento** (com exportação `.ics`), remoção de participantes antes do primeiro sorteio, delegação de co-organizadores entre usuários cadastrados e exclusão definitiva do evento pelo criador.
- **Dicas & Privacidade:** lista de desejos estruturada (links, tamanhos e *"O que prefiro NÃO ganhar"*), **Correio Secreto** anônimo entre tirador e sorteado, e proteção *"Segurar para Revelar"*.
- **Notificações automáticas:** envios configuráveis por **E-mail** (SMTP), **WhatsApp** (Evolution API) e **SMS** (Twilio/webhook) para convites, resultados do sorteio e alertas agendados pelo organizador.
- **Modo Dia da Festa & Mural Público (+7 dias):** guia interativo para a entrega dos presentes sem spoilers e revelação pública automática 7 dias após o evento.
- **Métricas opcionais:** suporte integrado a **Matomo** respeitando a privacidade e sem parâmetros sensíveis de URL.

---

## Telas do Aplicativo

| Início | Gerenciar Evento | Sortear | Revelação | Mural Público (+7d) |
| :---: | :---: | :---: | :---: | :---: |
| <img src="mobile/play-store-assets/screenshots/01-inicio.png" width="170" /> | <img src="mobile/play-store-assets/screenshots/02-evento-criado.png" width="170" /> | <img src="mobile/play-store-assets/screenshots/03-realizacao-sorteio.png" width="170" /> | <img src="mobile/play-store-assets/screenshots/04-sorteio-revelado.png" width="170" /> | <img src="mobile/play-store-assets/screenshots/05-pagina-publica.png" width="170" /> |

---

## Stack Técnica

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2 (Async + `asyncpg`), Alembic, PostgreSQL 17, `aiosmtplib`, `httpx`, Pydantic Settings.
- **Frontend:** React 19, TypeScript, React Router 7, Vite 6, Design System geométrico inspirado na Bauhaus.
- **Mobile:** Capacitor 7 (Android & iOS) com suporte a Deep Links (`assetlinks.json` / `apple-app-site-association`).
- **Testes & CI:** Vitest + Testing Library (`frontend`) e `pytest` + `pytest-asyncio` (`backend`) configurados no GitHub Actions (`.github/workflows/ci.yml`).

---

## Como Executar com Docker

```bash
cp .env.example .env
# Edite .env com senhas seguras e suas credenciais SMTP/WhatsApp
docker compose up -d --build
```

A aplicação ficará disponível em `http://localhost:8096` (healthcheck em `http://localhost:8096/api/health`).

---

## Desenvolvimento Local

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Configure DATABASE_URL apontando para um banco PostgreSQL 17 e rode as migrations:
alembic upgrade head
uvicorn app.main:app --reload --port 8096
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

O servidor Vite sobe em `http://localhost:5173` com proxy de `/api` para `http://127.0.0.1:8096`.

---

## Testes Automatizados

### Frontend

```bash
cd frontend
npm run typecheck
npm test
```

### Backend

> **Atenção:** a suíte `pytest` executa `TRUNCATE TABLE ... CASCADE` antes de cada teste em `tests/conftest.py`. **Nunca** aponte `DATABASE_URL` para um banco de dados de produção — utilize sempre um banco dedicado exclusivo para testes (ex.: `advinha_test`).

```bash
cd backend
DATABASE_URL="postgresql+asyncpg://advinha:advinha@localhost:5432/advinha_test" IS_TESTING=true pytest -v
```

---

## Publicação Android & iOS

Consulte o guia completo em [mobile/STORE_PUBLISHING.md](mobile/STORE_PUBLISHING.md) para gerar o bundle mobile, configurar keystores privadas locais, assinar `.aab` para a Google Play Store e arquivar no Xcode para a Apple App Store.

---

## Créditos e Licença

Desenvolvido em código aberto por **[Tiago Braga](https://tiagobraga.curio.ia.br)** por meio de *vibe coding* utilizando o ambiente **Antigravity Google**.

Distribuído sob a licença [MIT](LICENSE).
