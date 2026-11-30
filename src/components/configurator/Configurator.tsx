import { useMemo, useState } from "react";
import {
  IoChevronDown,
  IoChevronForward,
  IoDownloadOutline,
} from "react-icons/io5";
import configuratorData from "./configurator.json";

interface ConfiguratorOption {
  id: string;
  title: string;
}

interface ConfiguratorField {
  id: string;
  title: string;
}

interface ConfiguratorSection {
  id: string;
  title: string;
  type: "single" | "multi" | "fields";
  options?: ConfiguratorOption[];
  fields?: ConfiguratorField[];
}

interface ConfiguratorProps {
  /** Partition Location value owned by the Sidebar (input at the top). */
  partitionLocation: string;
}

interface ConfiguratorState {
  single: Record<string, string | undefined>;
  multi: Record<string, string[]>;
  fields: Record<string, Record<string, string>>;
}

const SECTIONS = (configuratorData as { sections: ConfiguratorSection[] })
  .sections;

const optionButtonClass = (active: boolean): string =>
  "pointer-events-auto w-full break-words rounded border px-2 py-[3px] text-left text-[10px] font-semibold transition-all " +
  (active
    ? "border-white bg-white text-black"
    : "border-white/30 text-white/80 hover:bg-white/[0.16] hover:text-white");

export function Configurator({ partitionLocation }: ConfiguratorProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [state, setState] = useState<ConfiguratorState>({
    single: {},
    multi: {},
    fields: {},
  });

  const toggleSection = (id: string) =>
    setOpenSection((prev) => (prev === id ? null : id));

  const openNextSection = (sectionId: string) => {
    const index = SECTIONS.findIndex((section) => section.id === sectionId);
    const next = SECTIONS[index + 1];
    setOpenSection(next ? next.id : null);
  };

  const selectSingle = (sectionId: string, optionId: string) => {
    const isDeselect = state.single[sectionId] === optionId;

    setState((prev) => ({
      ...prev,
      single: {
        ...prev.single,
        [sectionId]: isDeselect ? undefined : optionId,
      },
    }));

    // Wizard-style auto-advance: selecting an option collapses the current
    // section and opens the next one. Deselecting keeps the section open.
    if (!isDeselect) {
      openNextSection(sectionId);
    }
  };

  const toggleMulti = (sectionId: string, optionId: string) =>
    setState((prev) => {
      const current = prev.multi[sectionId] ?? [];
      const next = current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId];
      return { ...prev, multi: { ...prev.multi, [sectionId]: next } };
    });

  const setFieldValue = (sectionId: string, fieldId: string, value: string) =>
    setState((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [sectionId]: { ...prev.fields[sectionId], [fieldId]: value },
      },
    }));

  const quoteJson = useMemo(() => {
    const result: Record<string, unknown> = {
      partitionLocation,
    };

    for (const section of SECTIONS) {
      if (section.type === "single") {
        result[section.id] = state.single[section.id] ?? null;
      } else if (section.type === "multi") {
        result[section.id] = state.multi[section.id] ?? [];
      } else {
        result[section.id] = state.fields[section.id] ?? {};
      }
    }

    return result;
  }, [partitionLocation, state]);

  const handleSendQuote = () => {
    // Placeholder: no backend wired yet. JSON is ready in `quoteJson`.
    console.log("[Configurator] quote payload", quoteJson);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(quoteJson, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "quote.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const sectionSummary = (section: ConfiguratorSection): string => {
    if (section.type === "single") {
      const selected = state.single[section.id];
      return section.options?.find((o) => o.id === selected)?.title ?? "";
    }
    if (section.type === "multi") {
      const count = (state.multi[section.id] ?? []).length;
      return count > 0 ? String(count) : "";
    }
    return "";
  };

  return (
    <div className="border-t border-white px-2 py-2">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="pointer-events-auto flex w-full items-center justify-between gap-2 text-xs font-semibold text-white"
      >
        <span>Configurator</span>
        {isExpanded ? (
          <IoChevronDown className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <IoChevronForward className="h-3.5 w-3.5" aria-hidden />
        )}
      </button>

      {isExpanded ? (
        <div className="mt-2 max-h-[45vh] space-y-1 overflow-y-auto pr-1">
          {SECTIONS.map((section) => {
            const isOpen = openSection === section.id;
            const summary = sectionSummary(section);

            return (
              <div key={section.id} className="rounded border border-white/25">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isOpen}
                  className="pointer-events-auto flex w-full items-center justify-between gap-2 px-2 py-[5px] text-[10px] font-semibold uppercase tracking-wide text-white/90"
                >
                  <span className="truncate">{section.title}</span>
                  <span className="flex min-w-0 items-center gap-1">
                    {summary ? (
                      <span className="truncate normal-case tracking-normal text-white/55">
                        {summary}
                      </span>
                    ) : null}
                    {isOpen ? (
                      <IoChevronDown className="h-3 w-3 shrink-0" aria-hidden />
                    ) : (
                      <IoChevronForward
                        className="h-3 w-3 shrink-0"
                        aria-hidden
                      />
                    )}
                  </span>
                </button>

                {isOpen ? (
                  <div className="space-y-1 border-t border-white/15 px-2 py-1.5">
                    {section.type === "fields"
                      ? section.fields?.map((field) => (
                          <input
                            key={field.id}
                            type="text"
                            value={state.fields[section.id]?.[field.id] ?? ""}
                            onChange={(event) =>
                              setFieldValue(
                                section.id,
                                field.id,
                                event.target.value,
                              )
                            }
                            placeholder={field.title}
                            className="pointer-events-auto h-7 w-full rounded border border-white/30 bg-white/[0.08] px-2 text-[10px] text-white placeholder:text-white/45 focus:border-emerald-400 focus:outline-none"
                          />
                        ))
                      : section.options?.map((option) => {
                          const active =
                            section.type === "single"
                              ? state.single[section.id] === option.id
                              : (state.multi[section.id] ?? []).includes(
                                  option.id,
                                );

                          return (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() =>
                                section.type === "single"
                                  ? selectSingle(section.id, option.id)
                                  : toggleMulti(section.id, option.id)
                              }
                              aria-pressed={active}
                              className={optionButtonClass(active)}
                            >
                              {option.title}
                            </button>
                          );
                        })}
                  </div>
                ) : null}
              </div>
            );
          })}

          <div className="mt-1 flex items-center gap-1">
            <button
              type="button"
              onClick={handleSendQuote}
              className="pointer-events-auto flex-1 rounded border border-white/40 px-2 py-[5px] text-[10px] font-semibold uppercase tracking-wide text-white/80 hover:bg-white/[0.16] hover:text-white"
            >
              Request a Quote
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              aria-label="Download JSON"
              title="Download JSON"
              className="pointer-events-auto flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded border border-white/40 text-white/80 hover:bg-white/[0.16] hover:text-white"
            >
              <IoDownloadOutline className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
