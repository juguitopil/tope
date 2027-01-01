import { useEffect, useRef, useState } from "react";
import { fromUnits } from "../core/amounts";
import type { TokenAmount } from "../core/link";
import { contractUrl } from "../core/network";
import { readAsset, type Token } from "../core/reader";
import type { Gate, GateMood } from "./gate";

export const shorten = (id: string) => `${id.slice(0, 5)}…${id.slice(-5)}`;
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Decorative: the same information is always present as text. */
export function GateView({ mood }: { mood: GateMood }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const gate = useRef<Gate>(null);
  const latestMood = useRef(mood);
  latestMood.current = mood;

  useEffect(() => {
    let active = true;
    import("./gate")
      .then(({ createGate }) => {
        if (!active || !canvas.current) return;
        gate.current = createGate(canvas.current);
        gate.current.setMood(latestMood.current);
      })
      .catch((error) => console.warn("3D view unavailable", error));
    return () => {
      active = false;
      gate.current?.dispose();
      gate.current = null;
    };
  }, []);
  useEffect(() => gate.current?.setMood(mood), [mood]);

  return <canvas ref={canvas} className="gate" aria-hidden="true" />;
}

export function useTokens(amounts: TokenAmount[]): Record<string, Token> {
  const [tokens, setTokens] = useState<Record<string, Token>>({});
  const ids = amounts.map((amount) => amount.token).join();
  useEffect(() => {
    let active = true;
    Promise.all(ids.split(",").filter(Boolean).map(readAsset)).then((found) => {
      if (active) setTokens(Object.fromEntries(found.map((token) => [token.id, token])));
    });
    return () => void (active = false);
  }, [ids]);
  return tokens;
}

export function describeAmount({ token, units }: TokenAmount, tokens: Record<string, Token>): string {
  const details = tokens[token];
  if (!details) return "…";
  const amount = fromUnits(BigInt(units), details.decimals);
  return `${amount} ${details.symbol || (units === "1" ? "item" : "items")}`;
}

export function ContractLink({ id }: { id: string }) {
  return (
    <a href={contractUrl(id)} target="_blank" rel="noreferrer" title={id}>
      {shorten(id)}
    </a>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="button"
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}
