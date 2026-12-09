import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { EdgeRef } from "../api/types";
import type { RoadRecord, RoadStatus } from "../lib/roads";
import { roadLabel, searchRoads, uniqueEdges } from "../lib/roads";
import { edgeKey, formatEdge } from "../lib/edges";

interface RoadPickerProps {
  roads: RoadRecord[];
  selectedEdge: EdgeRef | null;
  selectedRoad: RoadRecord | null;
  selectedStatus: RoadStatus | null;
  suggestedEdges: EdgeRef[];
  fallbackEdges: EdgeRef[];
  disabledReason?: string | null;
  onSelect: (edge: EdgeRef | null) => void;
}

interface PickerOption {
  key: string;
  edge: EdgeRef;
  label: string;
  detail: string;
}

function optionFromRoad(road: RoadRecord): PickerOption {
  return {
    key: road.key,
    edge: road.edge,
    label: road.name,
    detail: `${road.edge[0]}→${road.edge[1]} · key ${road.edge[2]} · ${road.roadClass}${road.bridge ? " · bridge" : ""}`,
  };
}

function optionFromEdge(edge: EdgeRef): PickerOption {
  return {
    key: edgeKey(edge),
    edge,
    label: `Unnamed road ${formatEdge(edge)}`,
    detail: "Edge from current run state",
  };
}

export function RoadPicker({
  roads,
  selectedEdge,
  selectedRoad,
  selectedStatus,
  suggestedEdges,
  fallbackEdges,
  disabledReason,
  onSelect,
}: RoadPickerProps) {
  const baseId = useId();
  const listId = `${baseId}-listbox`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const previousSelectionRef = useRef<EdgeRef | null>(selectedEdge);

  useEffect(() => {
    if (previousSelectionRef.current && !selectedEdge) {
      setQuery("");
    }
    previousSelectionRef.current = selectedEdge;
  }, [selectedEdge]);

  const roadsByKey = useMemo(
    () => new Map(roads.map((road) => [road.key, road])),
    [roads],
  );

  const options = useMemo<PickerOption[]>(() => {
    if (roads.length > 0) {
      if (query.trim() !== "") {
        return searchRoads(roads, query, 40).map(optionFromRoad);
      }
      const keys: string[] = [];
      const addKey = (edge: EdgeRef) => {
        const key = edgeKey(edge);
        if (!keys.includes(key) && roadsByKey.has(key)) {
          keys.push(key);
        }
      };
      if (selectedEdge) {
        addKey(selectedEdge);
      }
      for (const edge of suggestedEdges) {
        addKey(edge);
      }
      for (const road of roads) {
        if (road.bridge) {
          addKey(road.edge);
        }
      }
      return keys
        .slice(0, 20)
        .map((key) => optionFromRoad(roadsByKey.get(key)!));
    }

    const source =
      query.trim() === ""
        ? uniqueEdges([...(selectedEdge ? [selectedEdge] : []), ...fallbackEdges])
        : uniqueEdges(fallbackEdges).filter((edge) =>
            edgeKey(edge).includes(query.trim()),
          );
    return source.slice(0, 20).map(optionFromEdge);
  }, [
    roads,
    roadsByKey,
    query,
    selectedEdge,
    suggestedEdges,
    fallbackEdges,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        event.target instanceof Node &&
        !wrapperRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, []);

  const choose = (option: PickerOption) => {
    onSelect(option.edge);
    setQuery(option.label);
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) =>
        options.length === 0 ? 0 : Math.min(options.length - 1, index + 1),
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) =>
        options.length === 0 ? 0 : Math.max(0, index - 1),
      );
      return;
    }
    if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
      return;
    }
    if (event.key === "Enter") {
      if (open && options[activeIndex]) {
        event.preventDefault();
        choose(options[activeIndex]);
      }
      return;
    }
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
      } else if (selectedEdge) {
        event.preventDefault();
        onSelect(null);
        setQuery("");
      }
    }
  };

  const activeOptionId =
    open && options[activeIndex]
      ? `${baseId}-option-${activeIndex}`
      : undefined;

  return (
    <div className="road-picker" ref={wrapperRef}>
      <label className="field road-picker-field" htmlFor={`${baseId}-input`}>
        <span className="field-label">Road</span>
        <input
          id={`${baseId}-input`}
          className="road-picker-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          aria-describedby={`${baseId}-help`}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search road name or edge key"
          value={query}
          disabled={Boolean(disabledReason)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
      </label>
      <span id={`${baseId}-help`} className="sr-only">
        Type to filter the local road layer. Use arrow keys to choose a directed
        keyed edge and Enter to select it. Parallel edges are separate options.
      </span>

      {open ? (
        <ul className="road-options" id={listId} role="listbox">
          {options.length === 0 ? (
            <li className="road-option-empty" role="presentation">
              {roads.length === 0
                ? "No local road layer is loaded. Route and hazard edges remain selectable."
                : "No matching road. Try a road name, edge key, or bridge."}
            </li>
          ) : (
            options.map((option, index) => (
              <li
                key={option.key}
                id={`${baseId}-option-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={`road-option${index === activeIndex ? " is-active" : ""}`}
                onMouseEnter={() => {
                  setActiveIndex(index);
                }}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(option);
                }}
              >
                <span className="road-option-name">{option.label}</span>
                <span className="road-option-detail">{option.detail}</span>
              </li>
            ))
          )}
        </ul>
      ) : null}

      <div className="selected-road" aria-live="polite">
        {selectedRoad ? (
          <>
            <span className="selected-road-label">
              {selectedRoad.bridge ? "Bridge · " : ""}
              {roadLabel(selectedRoad)}
            </span>
            {selectedStatus ? (
              <span className={`road-state road-state-${selectedStatus}`}>
                {selectedStatus === "active"
                  ? "Active route"
                  : selectedStatus === "previous"
                    ? "Previous route"
                    : selectedStatus === "blocked"
                      ? "Blocked"
                      : selectedStatus === "risk"
                        ? "High risk"
                        : selectedStatus === "caution"
                          ? "Caution"
                          : "Open"}
              </span>
            ) : null}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                onSelect(null);
                setQuery("");
              }}
            >
              Clear
            </button>
          </>
        ) : selectedEdge ? (
          <>
            <span className="selected-road-label">
              Selected edge {formatEdge(selectedEdge)}
            </span>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                onSelect(null);
                setQuery("");
              }}
            >
              Clear
            </button>
          </>
        ) : (
          <span className="selected-road-hint">
            No road selected. Pick a directed edge on the map or in the list.
          </span>
        )}
      </div>
    </div>
  );
}
