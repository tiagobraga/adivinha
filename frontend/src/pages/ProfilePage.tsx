import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausDialog } from "../components/ui/BauhausDialog";
import { BauhausInput } from "../components/ui/BauhausInput";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";
import { useAuth } from "../context/AuthContext";

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone_e164 || "");
  const [saving, setSaving] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePass, setDeletePass] = useState("");
  const [deleting, setDeleting] = useState(false);

  if (!user) {
    return (
      <div style={{ maxWidth: 640, margin: "0 auto" }} className="bh-stack">
        <ComponentBoundary title="Gerenciar Perfil e Exclusão de Conta">
          <BauhausCard tone="surface">
            <BauhausSectionHeader
              shape="square"
              eyebrow="CONTA E PRIVACIDADE"
              title="Gerenciar Perfil e Exclusão de Conta — Adivinha?"
              subtitle="Solicite a exclusão permanente dos seus dados pessoais diretamente pelo aplicativo ou pelo site."
            />
            <div className="bh-stack">
              <p style={{ margin: 0 }}>
                <strong>Como excluir sua conta em 3 passos:</strong>
              </p>
              <ol style={{ margin: 0, paddingLeft: 20 }}>
                <li>Entre na sua conta cadastrada do Adivinha?.</li>
                <li>Acesse esta página de perfil (<code>/perfil</code>).</li>
                <li>Clique em <strong>Excluir Minha Conta</strong> e confirme com sua senha atual.</li>
              </ol>
              <p className="bh-muted" style={{ margin: 0 }}>
                <strong>Dados excluídos imediatamente:</strong> nome de exibição, endereço de e-mail, WhatsApp/telefone e credenciais de acesso são anonimizados permanentemente. Apenas registros históricos anônimos de sorteios em andamento são preservados para não quebrar eventos de outros participantes.
              </p>
              <div className="bh-row">
                <Link to="/entrar" className="bh-btn bh-btn--primary">
                  Entrar para gerenciar ou excluir conta →
                </Link>
              </div>
              <p className="bh-help" style={{ margin: 0 }}>
                Dúvidas ou solicitação via atendimento: <a href="mailto:contato@curio.ia.br">contato@curio.ia.br</a>.
              </p>
            </div>
          </BauhausCard>
        </ComponentBoundary>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateProfile({ name, phone: phone.trim() || undefined });
      setUser(updated);
      notify("Perfil atualizado!", "success");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao salvar perfil.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    try {
      await api.deleteAccount(deletePass);
      setUser(null);
      setDeleteOpen(false);
      notify("Conta excluída.", "info");
      navigate("/");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível excluir a conta.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }} className="bh-stack">
      <ComponentBoundary title="Meu Perfil">
        <BauhausCard tone="surface">
          <BauhausSectionHeader
            shape="circle"
            eyebrow="CONTA"
            title="Meus Dados"
            subtitle={user.email}
          />
          <form onSubmit={handleSave} className="bh-stack">
            <BauhausInput label="Nome" required value={name} onChange={(e) => setName(e.target.value)} />
            <BauhausInput label="WhatsApp / Telefone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(61) 99999-9999" />
            <div>
              <BauhausButton type="submit" variant="secondary" loading={saving}>
                Salvar Alterações
              </BauhausButton>
            </div>
          </form>
        </BauhausCard>
      </ComponentBoundary>

      <ComponentBoundary title="Exclusão de Conta">
        <BauhausCard tone="paper">
          <BauhausSectionHeader
            shape="square"
            eyebrow="PRIVACIDADE E LOJAS"
            title="Excluir minha conta"
            subtitle="Seus dados de contato pessoais serão anonimizados imediatamente, preservando apenas os registros históricos necessários para não quebrar sorteios em andamento."
          />
          <BauhausButton variant="primary" size="sm" onClick={() => setDeleteOpen(true)}>
            Excluir Minha Conta
          </BauhausButton>
        </BauhausCard>
      </ComponentBoundary>

      <BauhausDialog open={deleteOpen} title="Confirmar exclusão de conta" onClose={() => setDeleteOpen(false)}>
        <form onSubmit={handleDelete} className="bh-stack">
          <p style={{ margin: 0 }}>Digite sua senha atual para confirmar a exclusão permanente da conta.</p>
          <BauhausInput
            label="Sua Senha"
            type="password"
            required
            value={deletePass}
            onChange={(e) => setDeletePass(e.target.value)}
          />
          <div className="bh-row" style={{ justifyContent: "flex-end" }}>
            <BauhausButton variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </BauhausButton>
            <BauhausButton type="submit" variant="primary" loading={deleting}>
              Confirmar Exclusão
            </BauhausButton>
          </div>
        </form>
      </BauhausDialog>
    </div>
  );
}
