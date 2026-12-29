// Questions before something is removed, and short messages after something is done.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./artwork.js";
import { Button } from "./components.js";

interface Question {
  title: string;
  body: string;
  /** The button repeats the verb in the title. */
  action: string;
  isDanger?: boolean;
}

interface Feedback {
  /** Resolves to true only when the person chose the action. */
  ask: (question: Question) => Promise<boolean>;
  toast: (message: string) => void;
}

const FeedbackContext = createContext<Feedback | undefined>(undefined);

export function useFeedback(): Feedback {
  const feedback = useContext(FeedbackContext);
  if (!feedback) throw new Error("useFeedback needs a FeedbackProvider above it");
  return feedback;
}

function QuestionDialog({ question, onAnswer }: { question: Question; onAnswer: (isConfirmed: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    // The safe choice gets the focus, so that pressing Enter never removes anything.
    cancel.current?.focus();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="question-title" onClose={() => onAnswer(dialog.current?.returnValue === "yes")}>
      <form method="dialog" className="dialog">
        <h2 id="question-title">{question.title}</h2>
        <p>{question.body}</p>
        <div className="row">
          <Button type="submit" value="yes" variant={question.isDanger ? "danger-solid" : "primary"}>{question.action}</Button>
          <Button type="submit" value="no" ref={cancel}>Cancel</Button>
        </div>
      </form>
    </dialog>
  );
}

export function CopyButton({ text, label = "Copy", isSmall }: { text: string; label?: string; isSmall?: boolean }) {
  const { toast } = useFeedback();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied");
    } catch {
      toast("Copying is blocked here. Select the text instead.");
    }
  };
  return <Button isSmall={isSmall} onClick={copy}><Icon name="copy" size={16} />{label}</Button>;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<{ id: number; question: Question; answer: (isConfirmed: boolean) => void }>();
  const lastId = useRef(0);
  const [message, setMessage] = useState<{ text: string }>();
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), 2600);
    return () => clearTimeout(timer);
  }, [message]);
  const ask = useCallback(
    (question: Question) =>
      new Promise<boolean>((resolve) => setAsked({ id: ++lastId.current, question, answer: resolve })),
    [],
  );
  const toast = useCallback((text: string) => setMessage({ text }), []);
  const feedback = useMemo(() => ({ ask, toast }), [ask, toast]);
  return (
    <FeedbackContext value={feedback}>
      {children}
      {asked && (
        <QuestionDialog
          key={asked.id}
          question={asked.question}
          onAnswer={(isConfirmed) => {
            // A dialog closes a moment after its button is pressed, when the next question may already be open.
            setAsked((current) => (current?.id === asked.id ? undefined : current));
            asked.answer(isConfirmed);
          }}
        />
      )}
      <div className="toasts" role="status">
        {message && <div className="toast"><Icon name="check" size={16} /><span>{message.text}</span></div>}
      </div>
    </FeedbackContext>
  );
}
