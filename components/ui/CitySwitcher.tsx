"use client";

import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { CITIES, CITY_IDS, type CityId } from "@/lib/cities/registry";
import { Popover } from "./Popover";

/** City selector shared by the Delhi and Mumbai maps: each city has its own URL. */
export function CitySwitcher({ current }: { current: CityId }) {
  return (
    <Popover
      label="Switch city"
      width={220}
      trigger={
        <>
          <span className="font-semibold text-[var(--ink)]">{CITIES[current].name}</span>
          <ChevronDown size={14} />
        </>
      }
    >
      {(close) => (
        <div className="flex flex-col">
          <div className="aq-eyebrow px-2.5 pb-1.5 pt-2">City</div>
          {CITY_IDS.map((id) => (
            <Link key={id} href={CITIES[id].mapPath} className="aq-row" onClick={close} aria-current={id === current ? "page" : undefined}>
              <span className="flex-1">
                <span className="block font-medium">{CITIES[id].name}</span>
                <span className="block text-[10.5px] tracking-[0.08em] text-[var(--muted)]">{CITIES[id].tagline}</span>
              </span>
              {id === current && <Check size={14} className="text-[var(--accent)]" />}
            </Link>
          ))}
        </div>
      )}
    </Popover>
  );
}
