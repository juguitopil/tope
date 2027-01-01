import QRCode from "qrcode";
import { type FormEvent, useEffect, useState } from "react";
import { fromUnits, toUnits } from "../core/amounts";
import { type ActionLink, encodeLink, type LinkArg } from "../core/link";
import { contracts } from "../core/network";
import { type ContractFunction, readAsset, readFunctions } from "../core/reader";
import { isInteger, toScVal, type ValueType } from "../core/values";
import { CopyButton, messageOf } from "./parts";

type Source = LinkArg["from"];
interface Draft {
  from: Source;
  text: string;
}

const SOURCES: Record<Source, string> = {
  signer: "Whoever opens the link",
  link: "A value I set now",
  person: "Ask the person",
};

const firstDraft = (type: ValueType | null): Draft => ({ from: type === "address" ? "signer" : "link", text: "" });

function toArg(name: string, type: ValueType | null, draft: Draft): LinkArg {
  if (!type) throw new Error(`"${name}" uses a type that links do not support yet`);
  const text = draft.text.trim();
  if (draft.from === "signer") return { name, type, from: "signer" };
  if (draft.from === "person") return { name, type, from: "person", label: text || name };
  try {
    toScVal(type, text);
  } catch (error) {
    throw new Error(`${name}: ${messageOf(error)}`);
  }
  return { name, type, from: "link", value: text };
}

async function toAmount(token: string, amount: string) {
  const { decimals } = await readAsset(token);
  return { token, units: toUnits(amount, decimals).toString() };
}

export function CreatePage() {
  const [contract, setContract] = useState("");
  const [functions, setFunctions] = useState<ContractFunction[]>([]);
  const [selected, setSelected] = useState<ContractFunction | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [form, setForm] = useState({
    title: "", note: "", max: "", token: contracts.xlm, receives: false, asset: "", min: "1",
  });
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const change = (fields: Partial<typeof form>) => {
    setForm((current) => ({ ...current, ...fields }));
    setUrl("");
  };
  const changeDraft = (name: string, fields: Partial<Draft>) => {
    setDrafts((current) => ({ ...current, [name]: { ...current[name], ...fields } }));
    setUrl("");
  };

  function choose(fn: ContractFunction) {
    setSelected(fn);
    setDrafts(Object.fromEntries(fn.inputs.map((input) => [input.name, firstDraft(input.type)])));
    setUrl("");
    setError("");
  }

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  function load(event: FormEvent) {
    event.preventDefault();
    setSelected(null);
    setFunctions([]);
    void attempt(async () => {
      const found = await readFunctions(contract.trim()).catch(() => {
        throw new Error("No contract with that ID was found on testnet. Check that you copied all 56 characters.");
      });
      setFunctions(found);
    });
  }

  function create(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    void attempt(async () => {
      const link: ActionLink = {
        v: 1,
        title: form.title.trim(),
        note: form.note.trim(),
        contract: contract.trim(),
        fn: selected.name,
        args: selected.inputs.map((input) => toArg(input.name, input.type, drafts[input.name])),
        spend: [await toAmount(form.token.trim(), form.max)],
        receive: form.receives ? [await toAmount(form.asset.trim(), form.min)] : [],
      };
      setUrl(location.href.split("#")[0] + encodeLink(link));
    });
  }

  return (
    <main className="create">
      <header>
        <h1>Make a link</h1>
        <p>Point it at a contract on testnet, choose what it does and set the most it may take.</p>
      </header>

      <form onSubmit={load} className="group">
        <label className="field">
          <span>Contract ID</span>
          <input
            required
            spellCheck={false}
            autoComplete="off"
            placeholder="C…"
            value={contract}
            onChange={(event) => {
              setContract(event.target.value);
              setFunctions([]);
              setSelected(null);
              setUrl("");
            }}
          />
        </label>
        <div className="actions">
          <button className="button primary" disabled={busy}>
            {busy && functions.length === 0 ? "Reading…" : "Read contract"}
          </button>
          <button type="button" className="button" onClick={() => setContract(contracts.donation)}>
            Use the sample donation contract
          </button>
        </div>
      </form>

      {functions.length > 0 && (
        <fieldset className="group choices">
          <legend>What should the link do?</legend>
          {functions.map((fn) => (
            <label key={fn.name}>
              <input type="radio" name="fn" checked={selected?.name === fn.name} onChange={() => choose(fn)} />
              <span>
                <strong>{fn.name}</strong>
                {fn.doc && <small>{fn.doc}</small>}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {selected && (
        <form onSubmit={create} className="group">
          {selected.inputs.map((input) => (
            <ArgumentField
              key={input.name}
              name={input.name}
              type={input.type}
              draft={drafts[input.name]}
              onChange={(fields) => changeDraft(input.name, fields)}
            />
          ))}

          <div className="pair">
            <label className="field">
              <span>Most it may take</span>
              <input
                required
                inputMode="decimal"
                placeholder="5"
                value={form.max}
                onChange={(event) => change({ max: event.target.value })}
              />
              <small>Write 0 if the action is free.</small>
            </label>
            <label className="field">
              <span>Token contract</span>
              <input
                required
                spellCheck={false}
                value={form.token}
                onChange={(event) => change({ token: event.target.value })}
              />
              <small>{form.token === contracts.xlm ? "This is XLM." : "Any token on testnet."}</small>
            </label>
          </div>

          <label className="check">
            <input
              type="checkbox"
              checked={form.receives}
              onChange={(event) => change({ receives: event.target.checked })}
            />
            <span>The person must receive something back</span>
          </label>
          {form.receives && (
            <div className="pair">
              <label className="field">
                <span>At least</span>
                <input
                  required
                  inputMode="decimal"
                  value={form.min}
                  onChange={(event) => change({ min: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Of this token contract</span>
                <input
                  required
                  spellCheck={false}
                  placeholder="C…"
                  value={form.asset}
                  onChange={(event) => change({ asset: event.target.value })}
                />
              </label>
            </div>
          )}

          <label className="field">
            <span>Title people will see</span>
            <input
              required
              maxLength={80}
              value={form.title}
              onChange={(event) => change({ title: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Short explanation (optional)</span>
            <input maxLength={240} value={form.note} onChange={(event) => change({ note: event.target.value })} />
          </label>
          <button className="button primary" disabled={busy}>
            {busy ? "Making link…" : "Make link"}
          </button>
        </form>
      )}

      <div aria-live="polite">
        {error && (
          <div className="notice bad">
            <strong>Check this</strong>
            <p>{error}</p>
          </div>
        )}
        {url && <Result url={url} />}
      </div>
    </main>
  );
}

interface ArgumentProps {
  name: string;
  type: ValueType | null;
  draft: Draft;
  onChange: (fields: Partial<Draft>) => void;
}

function ArgumentField({ name, type, draft, onChange }: ArgumentProps) {
  const sources = (Object.keys(SOURCES) as Source[]).filter((source) => source !== "signer" || type === "address");
  const looksLikeTokenAmount = type === "i128" && draft.from === "link" && /^\d+$/.test(draft.text);
  return (
    <div className="pair">
      <label className="field">
        <span>{name}</span>
        <select value={draft.from} onChange={(event) => onChange({ from: event.target.value as Source, text: "" })}>
          {sources.map((source) => (
            <option key={source} value={source}>
              {SOURCES[source]}
            </option>
          ))}
        </select>
      </label>
      {draft.from !== "signer" && (
        <label className="field">
          <span>{draft.from === "link" ? `Value (${type ?? "unsupported"})` : "Question to show"}</span>
          <input
            required
            value={draft.text}
            inputMode={draft.from === "link" && type && isInteger(type) ? "numeric" : "text"}
            onChange={(event) => onChange({ text: event.target.value })}
          />
          {type === "i128" && draft.from === "link" && (
            <small>
              {looksLikeTokenAmount
                ? `If this is an XLM amount, it means ${fromUnits(BigInt(draft.text), 7)} XLM.`
                : "In the smallest unit. 5 XLM is 50000000."}
            </small>
          )}
        </label>
      )}
    </div>
  );
}

function Result({ url }: { url: string }) {
  const [code, setCode] = useState("");
  useEffect(() => {
    let active = true;
    const colors = { dark: "#12262b", light: "#f6f9f9" };
    QRCode.toDataURL(url, { margin: 2, width: 480, errorCorrectionLevel: "L", color: colors }).then(
      (image) => active && setCode(image),
    );
    return () => void (active = false);
  }, [url]);
  return (
    <section className="result" aria-label="Your link">
      {code && <img src={code} alt="QR code that opens your link" width="200" height="200" />}
      <div>
        <h2>Your link is ready</h2>
        <p className="url">{url}</p>
        <div className="actions">
          <CopyButton text={url} label="Copy link" />
          <a className="button primary" href={url}>
            Open it
          </a>
        </div>
      </div>
    </section>
  );
}
