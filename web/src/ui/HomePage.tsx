import { ArrowRight } from "@phosphor-icons/react";
import { donation, ticket, trap, vote } from "../core/examples";
import { encodeLink } from "../core/link";
import { GateView } from "./parts";

const EXAMPLES = [
  { link: donation, limit: "5 XLM at most", what: "A donation" },
  { link: ticket, limit: "10 XLM at most, one ticket back", what: "A ticket" },
  { link: vote, limit: "Costs nothing", what: "A vote" },
];

export function HomePage() {
  return (
    <main className="home">
      <section className="hero">
        <GateView mood="demo" />
        <div className="hero-text">
          <h1>Links that can't overcharge you</h1>
          <p>
            Turn any function of a Stellar contract into a link. If it tries to take more than the link says, the whole
            transaction is undone.
          </p>
          <div className="actions">
            <a className="button primary" href="#create">
              Make a link
            </a>
            <a className="button" href={encodeLink(trap)}>
              Open a dishonest one
            </a>
          </div>
        </div>
      </section>

      <section className="examples" aria-labelledby="examples-title">
        <h2 id="examples-title">Open one. It runs on testnet.</h2>
        <ul>
          {EXAMPLES.map(({ link, limit, what }) => (
            <li key={link.fn}>
              <a href={encodeLink(link)}>
                <span className="what">{what}</span>
                <span className="title">{link.title}</span>
                <span className="limit">{limit}</span>
                <ArrowRight size={22} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="trap">
        <h2>Same words, different contract</h2>
        <div>
          <p>
            This link copies the donation above, letter by letter. Behind it, the contract asks for 50 XLM instead of 5.
            Open it and watch the guard stop it.
          </p>
          <a className="button primary" href={encodeLink(trap)}>
            Open the copy
          </a>
        </div>
      </section>
    </main>
  );
}
