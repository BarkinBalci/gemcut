"use client";

import type { FormEvent, Ref } from "react";
import { ClearIcon, SearchIcon } from "@/components/icons";

export interface SearchState {
  query: string;
  /** null: nothing searched yet (0 means searched, no hits). */
  count: number | null;
  failed: boolean;
}

export function SearchField({
  state,
  disabled,
  className = "",
  inputRef,
  onQueryChange,
  onSubmit,
  onClear,
  onBlur,
}: {
  state: SearchState;
  disabled: boolean;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onQueryChange: (query: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  onBlur?: () => void;
}) {
  const active = state.count !== null;
  const classes = ["gc-search", "is-sm", active && "is-find", disabled && "is-wait", className]
    .filter(Boolean)
    .join(" ");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form className={classes} role="search" onSubmit={submit}>
      <SearchIcon />
      <input
        ref={inputRef}
        type="search"
        placeholder="Find a moment"
        aria-label="Find a moment"
        enterKeyHint="search"
        autoComplete="off"
        disabled={disabled}
        value={state.query}
        onChange={(event) => onQueryChange(event.currentTarget.value)}
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClear();
        }}
      />
      {active && (
        <span className={`gc-hits${state.count === 0 ? " is-none" : ""}`} role="status">
          {state.count}
          <span className="vh"> found</span>
        </span>
      )}
      {state.failed && (
        <button className="vp-retry" type="submit">
          Try again
        </button>
      )}
      {(state.query !== "" || active) && !disabled && (
        <button
          className="gc-clr"
          type="button"
          aria-label="Clear search"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClear}
        >
          <ClearIcon />
        </button>
      )}
    </form>
  );
}
