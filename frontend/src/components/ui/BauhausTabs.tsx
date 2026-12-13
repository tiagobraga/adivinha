import React from "react";

export interface TabDef {
  id: string;
  label: string;
}

interface BauhausTabsProps {
  tabs: TabDef[];
  activeId: string;
  onSelect: (id: string) => void;
}

export function BauhausTabs({ tabs, activeId, onSelect }: BauhausTabsProps) {
  return (
    <div className="bh-tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === activeId}
          className="bh-tab"
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
