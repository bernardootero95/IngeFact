"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface PricingTab {
  /** También es el ancla de la URL: /precios#pos abre esa pestaña. */
  id: string;
  label: string;
  hint: string;
  content: ReactNode;
}

/**
 * Pestañas accesibles (patrón tablist de WAI-ARIA). Los paneles ocultos se
 * renderizan con `hidden`, así su contenido sigue en el HTML para buscadores.
 */
export function PricingTabs({ tabs }: { tabs: PricingTab[] }) {
  const [activeId, setActiveId] = useState(tabs[0].id);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const syncWithHash = () => {
      const fromHash = window.location.hash.slice(1);
      if (tabs.some((tab) => tab.id === fromHash)) setActiveId(fromHash);
    };
    syncWithHash();
    window.addEventListener("hashchange", syncWithHash);
    return () => window.removeEventListener("hashchange", syncWithHash);
  }, [tabs]);

  const select = (index: number, focus = false) => {
    const tab = tabs[index];
    setActiveId(tab.id);
    window.history.replaceState(null, "", index === 0 ? window.location.pathname : `#${tab.id}`);
    if (focus) buttons.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = tabs.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    select(next, true);
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label="Productos"
        className="mx-auto grid max-w-[640px] grid-cols-2 gap-1.5 rounded-brand-lg border border-neutralCustom-100 bg-white p-1.5"
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === activeId;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                buttons.current[index] = el;
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`flex min-h-11 flex-col items-center justify-center rounded-brand-md px-3 py-2.5 text-center transition-colors ${
                selected ? "bg-brand-600 text-white" : "text-neutralCustom-800 hover:bg-brand-50 hover:text-brand-600"
              }`}
            >
              <span className="text-[15px] font-bold">{tab.label}</span>
              <span className={`text-xs ${selected ? "text-brand-50" : "text-neutralCustom-500"}`}>{tab.hint}</span>
            </button>
          );
        })}
      </div>

      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab.id}`}
          hidden={tab.id !== activeId}
          tabIndex={0}
          className="rounded-brand-lg pt-12"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
