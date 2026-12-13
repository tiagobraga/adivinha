import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { ParticipantMeOut, WishlistItem } from "../../api/types";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausInput } from "../ui/BauhausInput";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { BauhausTextarea } from "../ui/BauhausTextarea";

const MAX_ITEMS = 5;

export function isValidHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function WishListEditorWidget({
  me,
  onUpdated,
}: {
  me: ParticipantMeOut;
  onUpdated: (next: ParticipantMeOut) => void;
}) {
  const { notify } = useToast();
  const [giftHints, setGiftHints] = useState(me.gift_hints || "");
  const [items, setItems] = useState<WishlistItem[]>(me.wishlist_items || []);
  const [clothingSize, setClothingSize] = useState(me.clothing_size || "");
  const [shoeSize, setShoeSize] = useState(me.shoe_size || "");
  const [avoidGifts, setAvoidGifts] = useState(me.avoid_gifts || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addItem = () => {
    if (items.length >= MAX_ITEMS) return;
    setItems((prev) => [...prev, { title: "", url: "", notes: "" }]);
  };

  const updateItem = (idx: number, patch: Partial<WishlistItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedItems: WishlistItem[] = [];
    for (const item of items) {
      const title = item.title.trim();
      if (!title) continue;
      const url = (item.url || "").trim();
      if (url && !isValidHttpUrl(url)) {
        setError(`Link inválido em "${title}": use apenas endereços iniciando com https:// ou http://.`);
        return;
      }
      cleanedItems.push({
        title,
        url: url || null,
        notes: (item.notes || "").trim() || null,
      });
    }

    setSaving(true);
    try {
      const updated = await api.updateWishlist(me.event_code, {
        gift_hints: giftHints,
        wishlist_items: cleanedItems,
        clothing_size: clothingSize.trim() || null,
        shoe_size: shoeSize.trim() || null,
        avoid_gifts: avoidGifts,
      });
      onUpdated(updated);
      notify("Dicas e lista de desejos salvas!", "success");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível salvar suas dicas.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="triangle"
        eyebrow="SUAS PREFERÊNCIAS"
        title="Minhas Dicas de Presente"
        subtitle="Apenas quem tirou você (e o organizador) vê suas dicas antes da revelação pós-evento."
      />
      <form onSubmit={handleSave} className="bh-stack">
        <BauhausTextarea
          label="Dicas gerais e gostos pessoais"
          value={giftHints}
          onChange={(e) => setGiftHints(e.target.value)}
          disabled={!me.can_edit_hints}
          placeholder="Ex: Adoro doces artesanais, café especial, livros de história..."
        />

        <div className="bh-stack" style={{ gap: 10 }}>
          <div className="bh-row-between">
            <span className="bh-label">Sugestões específicas (até {MAX_ITEMS})</span>
            {me.can_edit_hints && (
              <BauhausButton
                variant="outline"
                size="sm"
                onClick={addItem}
                disabled={items.length >= MAX_ITEMS}
              >
                + Adicionar sugestão ({items.length}/{MAX_ITEMS})
              </BauhausButton>
            )}
          </div>

          {items.map((item, idx) => (
            <div
              key={idx}
              className="bh-card bh-card--paper bh-stack"
              style={{ padding: 12, boxShadow: "var(--shadow-sm)", gap: 10 }}
            >
              <div className="bh-row-between">
                <strong>Item {idx + 1}</strong>
                {me.can_edit_hints && (
                  <BauhausButton variant="outline" size="sm" onClick={() => removeItem(idx)}>
                    Remover
                  </BauhausButton>
                )}
              </div>
              <BauhausInput
                label="Nome do presente"
                value={item.title}
                disabled={!me.can_edit_hints}
                onChange={(e) => updateItem(idx, { title: e.target.value })}
                placeholder="Ex: Caneca térmica inox"
              />
              <div className="bh-grid-2">
                <BauhausInput
                  label="Link de referência (opcional)"
                  type="url"
                  value={item.url || ""}
                  disabled={!me.can_edit_hints}
                  onChange={(e) => updateItem(idx, { url: e.target.value })}
                  placeholder="https://loja.com/produto"
                />
                <BauhausInput
                  label="Cor / detalhe (opcional)"
                  value={item.notes || ""}
                  disabled={!me.can_edit_hints}
                  onChange={(e) => updateItem(idx, { notes: e.target.value })}
                  placeholder="Ex: Preta ou azul"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="bh-grid-2">
          <BauhausInput
            label="Tamanho de roupa (opcional)"
            value={clothingSize}
            disabled={!me.can_edit_hints}
            onChange={(e) => setClothingSize(e.target.value)}
            placeholder="Ex: M / 40"
          />
          <BauhausInput
            label="Número de calçado (opcional)"
            value={shoeSize}
            disabled={!me.can_edit_hints}
            onChange={(e) => setShoeSize(e.target.value)}
            placeholder="Ex: 39"
          />
        </div>

        <BauhausTextarea
          label="O que prefiro NÃO ganhar / Restrições"
          value={avoidGifts}
          disabled={!me.can_edit_hints}
          onChange={(e) => setAvoidGifts(e.target.value)}
          placeholder="Ex: Sou alérgico a amendoim / não uso perfumes doces"
        />

        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}

        {me.can_edit_hints ? (
          <div>
            <BauhausButton type="submit" variant="secondary" loading={saving}>
              Salvar Minhas Dicas
            </BauhausButton>
          </div>
        ) : (
          <BauhausAlert tone="info">A edição de dicas encerrou na data do evento.</BauhausAlert>
        )}
      </form>
    </BauhausCard>
  );
}
