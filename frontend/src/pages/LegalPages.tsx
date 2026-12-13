import React from "react";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";

export function AboutPage() {
  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="triangle"
        eyebrow="SOBRE O PROJETO"
        title="Sobre — Adivinha?"
      />
      <div className="bh-stack">
        <p>
          O aplicativo <em>Adivinha?</em> foi feito em código aberto por meio de vibe coding utilizando o ambiente Antigravity Google.
        </p>
        <p>
          Ele foi desenvolvido por{" "}
          <a href="https://tiagobraga.curio.ia.br" target="_blank" rel="noreferrer">
            <em>Tiago Braga</em>
          </a>{" "}
          e tem como objetivo permitir a realização de amigo oculto sem burocracia. O ambiente foi pensado para que até crianças sem e-mail ou telefone possam participar.
        </p>
        <p>
          Leia mais sobre meus projetos em{" "}
          <a href="https://tiagobraga.curio.ia.br" target="_blank" rel="noreferrer">
            minha página
          </a>
          . Bom evento!
        </p>
      </div>
    </BauhausCard>
  );
}

export function PrivacyPage() {
  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="circle"
        eyebrow="TRANSPARÊNCIA"
        title="Política de Privacidade — Adivinha?"
      />
      <div className="bh-stack">
        <p>
          O <strong>Adivinha?</strong> coleta apenas os dados estritamente necessários para organizar seu amigo oculto: nome de exibição, endereço de e-mail e/ou telefone WhatsApp/SMS, além das dicas e gostos de presentes cadastrados por você.
        </p>
        <p>
          <strong>Sigilo do Sorteio:</strong> Antes do encerramento do ciclo, apenas o participante (mediante PIN pessoal e códigos de 4 dígitos) e o organizador autenticado podem consultar os sorteios. As dicas de presentes ficam visíveis apenas para quem o sorteou, para você e para o organizador.
        </p>
        <p>
          <strong>Revelação Pública (+7 dias):</strong> Exatamente 7 dias após a data e hora do evento, os códigos individuais de 4 dígitos expiram e o mural do evento exibe apenas o nome de exibição, quem sorteou quem e os pedidos de presente (jamais e-mails, telefones ou perguntas anônimas).
        </p>
        <p>
          <strong>Métricas de Acesso:</strong> Utilizamos o <strong>Matomo</strong> em servidor próprio (<a href="https://matomo.curio.ia.br" target="_blank" rel="noreferrer">matomo.curio.ia.br</a>) para contabilizar acessos e navegação de forma agregada, sem compartilhamento com terceiros e sem registro de códigos pessoais, senhas ou resultados do sorteio.
        </p>
        <p>
          <strong>Exclusão de Dados:</strong> Você pode excluir sua conta a qualquer momento em <em>Conta → Excluir Minha Conta</em> ou solicitar atendimento pelo e-mail <a href="mailto:contato@curio.ia.br">contato@curio.ia.br</a>.
        </p>
      </div>
    </BauhausCard>
  );
}

export function TermsPage() {
  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="square"
        eyebrow="REGRAS DE USO"
        title="Termos de Uso — Adivinha?"
      />
      <div className="bh-stack">
        <p>
          Ao criar ou participar de um amigo oculto no <strong>Adivinha?</strong>, você concorda em fornecer contatos válidos apenas de pessoas que consentiram em participar do evento.
        </p>
        <p>
          Os sorteios seguem algoritmo matemático de ciclo único fechado com mínimo de 4 participantes e tornam-se imutáveis após executados.
        </p>
        <p>
          Contato do operador: <a href="mailto:contato@curio.ia.br">contato@curio.ia.br</a>.
        </p>
      </div>
    </BauhausCard>
  );
}
