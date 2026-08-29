"use client";

import { useState } from "react";
import styles from "../cog01.module.css";
import type { MiniQuestion as MiniQuestionType } from "../_lib/types";

export function MiniQuestion({ question }: { question: MiniQuestionType }) {
  const [selected, setSelected] = useState<number | null>(null);
  const isCorrect = selected !== null && selected === question.correctIndex;

  return (
    <div className={styles.question}>
      <p>{question.prompt}</p>
      {question.options.map((option, index) => {
        const showCorrect = selected === index && index === question.correctIndex;
        return (
          <button
            key={option}
            type="button"
            className={[styles.questionButton, showCorrect ? styles.questionButtonCorrect : ""].filter(Boolean).join(" ")}
            onClick={() => setSelected(index)}
          >
            {option}
          </button>
        );
      })}
      <small className={styles.questionFeedback}>
        {selected === null ? "" : isCorrect ? "Doğru." : "Haritaya yeniden bak ve tekrar dene."}
      </small>
    </div>
  );
}
