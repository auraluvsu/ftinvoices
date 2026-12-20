import { useEffect, useRef, useState } from "react";
import { useAppData } from "../appData";
import { askBooks, type ChatMessage } from "../lib/askBooks";
import { sendChat } from "../lib/db";
import { todayIso } from "../lib/format";

const EXAMPLES = [
  "What was our biggest expense in Q1?",
  "Do we have any duplicate receipts?",
  "How has our spending changed over the last 6 months?",
];

interface Turn {
  question: string;
  /** Missing while waiting for the reply. */
  answer?: string;
  error?: string;
}

/** A small chat that answers questions about the open client's books. Kept only while the page is open. */
export function AskBooks() {
  const { client, receipts, income, categories, recurring, filedQuarters } = useAppData();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const history = useRef<ChatMessage[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  const books = { client, receipts, income, categories, recurring, filedQuarters };
  const booksRef = useRef(books);
  useEffect(() => {
    booksRef.current = books;
  });

  // Keep the newest message in view inside the box, without scrolling the page.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setQuestion("");
    const finish = (result: Partial<Turn>) =>
      setTurns((prev) => [...prev.slice(0, -1), { question: q, ...result }]);
    setTurns((prev) => [...prev, { question: q }]);
    try {
      const r = await askBooks(history.current, q, {
        today: todayIso(),
        getBooks: () => booksRef.current,
        send: sendChat,
      });
      history.current = r.history;
      finish({ answer: r.answer });
    } catch (e) {
      finish({ error: e instanceof Error ? e.message : String(e) });
      setQuestion((now) => now || q);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card panel ask" aria-labelledby="ask-title">
      <header className="chart-head">
        <div>
          <h3 id="ask-title">Ask about your books</h3>
          <span className="muted">Answers come from {client.name}’s receipts and income</span>
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            className="link-btn"
            disabled={busy}
            onClick={() => {
              setTurns([]);
              history.current = [];
            }}
          >
            Clear
          </button>
        )}
      </header>

      {turns.length === 0 ? (
        <div className="chips">
          {EXAMPLES.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => void ask(q)}>
              {q}
            </button>
          ))}
        </div>
      ) : (
        <div className="ask-log" ref={logRef} role="log" aria-busy={busy} tabIndex={0}>
          {turns.map((t, i) => (
            <div key={i} className="ask-turn">
              <p className="ask-question">{t.question}</p>
              {t.error ? (
                <p className="ask-answer ask-error">{t.error}</p>
              ) : (
                <p className={`ask-answer${t.answer ? "" : " muted"}`}>
                  {t.answer ?? "Checking your books…"}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question…"
          aria-label="Question about your books"
          maxLength={500}
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !question.trim()}>
          Ask
        </button>
      </form>
    </section>
  );
}
