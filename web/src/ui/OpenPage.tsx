import { type FormEvent, useEffect, useRef, useState } from "react";
import { type GuardError, type Preview, previewLink, type Receipt, submit } from "../core/guard";
import type { Concern } from "../core/inspect";
import type { ActionLink } from "../core/link";
import { contracts, transactionUrl } from "../core/network";
import type { Wallet } from "../wallet/wallets";
import type { GateMood } from "./gate";
import { ContractLink, describeAmount, GateView, messageOf, shorten, useTokens } from "./parts";

type Stage =
  | { name: "idle" }
  | { name: "checking" }
  | { name: "preview"; preview: Preview }
  | { name: "signing" }
  | { name: "done"; receipt: Receipt }
  | { name: "error"; message: string };

const BLOCKED_TEXT: Record<GuardError, string> = {
  "spend-limit": "It asks for more than this link allows.",
  "received-too-little": "You would receive less than this link promises.",
  "approval-left": "It tries to keep permission to spend from your wallet later.",
  expired: "The check took too long. Try again.",
  "invalid-rules": "The limits in this link are not valid.",
};

function describeConcern(concern: Concern): string {
  switch (concern.kind) {
    case "approval":
      return `It asks for permission to spend later from ${shorten(concern.contract)}.`;
    case "unlisted-token":
      return `It moves a token the link does not mention: ${shorten(concern.contract)}.`;
    case "other-contract":
      return `It also runs "${concern.fn}" on ${shorten(concern.contract)}.`;
    case "deploys-contract":
      return "It creates a new contract in your name.";
  }
}

function moodOf(stage: Stage): GateMood {
  if (stage.name === "done") return "pass";
  if (stage.name !== "preview") return "waiting";
  return stage.preview.status === "blocked" || stage.preview.status === "refused" ? "blocked" : "waiting";
}

interface Props {
  link: ActionLink;
  wallet: Wallet | null;
  onConnect: (kind: Wallet["kind"]) => void;
  connecting: boolean;
}

export function OpenPage({ link, wallet, onConnect, connecting }: Props) {
  const [stage, setStage] = useState<Stage>({ name: "idle" });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const run = useRef(0);
  const tokens = useTokens([...link.spend, ...link.receive]);
  const questions = link.args.filter((arg) => arg.from === "person");

  async function check() {
    if (!wallet) return;
    const id = ++run.current;
    setStage({ name: "checking" });
    const next = await previewLink(link, wallet.address, answers).then(
      (preview): Stage => ({ name: "preview", preview }),
      (error): Stage => ({ name: "error", message: messageOf(error) }),
    );
    if (id === run.current) setStage(next);
  }

  useEffect(() => {
    if (wallet && questions.length === 0) void check();
    return () => void run.current++;
  }, [wallet?.address]);

  async function sign(preview: Extract<Preview, { status: "ready" }>) {
    if (!wallet) return;
    setStage({ name: "signing" });
    try {
      setStage({ name: "done", receipt: await submit(preview.transaction, wallet.sign) });
    } catch (error) {
      setStage({ name: "error", message: messageOf(error) });
    }
  }

  function answer(name: string, value: string) {
    run.current++;
    setAnswers((current) => ({ ...current, [name]: value }));
    setStage({ name: "idle" });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void check();
  }

  const caps = link.spend.map((cap) => describeAmount(cap, tokens));
  const free = link.spend.every((cap) => cap.units === "0");

  return (
    <main className="open">
      <GateView mood={moodOf(stage)} />
      <article className="sheet">
        <header>
          <h1>{link.title}</h1>
          {link.note && <p>{link.note}</p>}
          <p className="fine">These words come from whoever made the link. The limits below are enforced by a contract.</p>
        </header>

        <dl className="promise">
          <div>
            <dt>{free ? "Leaves your wallet" : "Leaves your wallet, at most"}</dt>
            <dd>{free ? "Nothing" : caps.join(" + ")}</dd>
          </div>
          {link.receive.length > 0 && (
            <div>
              <dt>Arrives in your wallet, at least</dt>
              <dd>
                {link.receive.map((floor) => describeAmount(floor, tokens)).join(" + ")}
              </dd>
            </div>
          )}
        </dl>

        {stage.name !== "done" && questions.length > 0 && (
          <form id="answers" onSubmit={onSubmit}>
            {questions.map((arg) => (
              <label key={arg.name} className="field">
                <span>{arg.label}</span>
                <input
                  required
                  autoComplete="off"
                  value={answers[arg.name] ?? ""}
                  onChange={(event) => answer(arg.name, event.target.value)}
                />
              </label>
            ))}
          </form>
        )}

        <div aria-live="polite">
          <Outcome stage={stage} caps={caps} tokens={tokens} />
        </div>

        {!wallet && (
          <div className="actions">
            <button type="button" className="button primary" disabled={connecting} onClick={() => onConnect("demo")}>
              {connecting ? "Preparing wallet…" : "Try with a demo wallet"}
            </button>
            <button type="button" className="button" disabled={connecting} onClick={() => onConnect("varial")}>
              Connect Varial
            </button>
            <p className="fine">The demo wallet is a throwaway test account with free test money. Nothing to install.</p>
          </div>
        )}
        {wallet && (stage.name === "idle" || stage.name === "checking") && (
          <button
            className="button primary"
            form={questions.length > 0 ? "answers" : undefined}
            type={questions.length > 0 ? "submit" : "button"}
            onClick={questions.length > 0 ? undefined : () => void check()}
            disabled={stage.name === "checking"}
          >
            {stage.name === "checking" ? "Checking what it does…" : "Check what it does"}
          </button>
        )}
        {stage.name === "preview" && stage.preview.status === "ready" && (
          <button
            type="button"
            className="button primary"
            onClick={() => stage.preview.status === "ready" && void sign(stage.preview)}
          >
            Sign and run
          </button>
        )}
        {stage.name === "signing" && (
          <button type="button" className="button primary" disabled>
            Waiting for the network…
          </button>
        )}
        {(stage.name === "error" || (stage.name === "preview" && stage.preview.status === "failed")) && (
          <button type="button" className="button" onClick={() => void check()}>
            Try again
          </button>
        )}

        <footer className="fine">
          Runs <code>{link.fn}</code> on <ContractLink id={link.contract} />, guarded by{" "}
          <ContractLink id={contracts.guard} />. Testnet only. The network fee is extra.
        </footer>
      </article>
    </main>
  );
}

type Tokens = ReturnType<typeof useTokens>;

function Outcome({ stage, caps, tokens }: { stage: Stage; caps: string[]; tokens: Tokens }) {
  if (stage.name === "error") {
    return (
      <div className="notice bad">
        <strong>That did not work</strong>
        <p>{stage.message}</p>
      </div>
    );
  }
  if (stage.name === "done") {
    return (
      <div className="notice good">
        <strong>Done, within the limit</strong>
        <p>
          <a href={transactionUrl(stage.receipt.hash)} target="_blank" rel="noreferrer">
            See the transaction
          </a>
        </p>
      </div>
    );
  }
  if (stage.name !== "preview") return null;
  const { preview } = stage;
  switch (preview.status) {
    case "ready":
      return (
        <div className="notice good">
          <strong>Checked against the live contract</strong>
          <p>It will take {preview.sends.map((sent) => describeAmount(sent, tokens)).join(" + ")}. Nothing else.</p>
        </div>
      );
    case "blocked":
      return (
        <div className="notice bad">
          <strong>Blocked. Nothing left your wallet.</strong>
          <p>{BLOCKED_TEXT[preview.reason]}</p>
          {preview.reason === "spend-limit" && (
            <p>
              The contract tried to take {preview.sends.map((sent) => describeAmount(sent, tokens)).join(" + ")}. The
              limit is {caps.join(" + ")}.
            </p>
          )}
        </div>
      );
    case "refused":
      return (
        <div className="notice bad">
          <strong>Not safe to sign</strong>
          <ul>
            {preview.concerns.map((concern) => (
              <li key={describeConcern(concern)}>{describeConcern(concern)}</li>
            ))}
          </ul>
        </div>
      );
    case "failed":
      return (
        <div className="notice bad">
          <strong>The contract rejected this action</strong>
          <p>You may have done it already, lack the balance, or given an answer it does not accept.</p>
          <details>
            <summary>Technical detail</summary>
            <pre>{preview.detail}</pre>
          </details>
        </div>
      );
  }
}
