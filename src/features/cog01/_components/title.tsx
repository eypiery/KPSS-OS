import { Fragment } from "react";
import styles from "../cog01.module.css";
import type { TitleFragment } from "../_lib/types";

export function Title({ fragments }: { fragments: TitleFragment[] }) {
  return (
    <>
      {fragments.map((fragment, index) => (
        <Fragment key={`${fragment.text}-${index}`}>
          {index > 0 && <br />}
          {fragment.emphasis ? <em className={styles.emphasis}>{fragment.text}</em> : fragment.text}
        </Fragment>
      ))}
    </>
  );
}
