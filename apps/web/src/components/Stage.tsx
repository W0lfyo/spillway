import { type ReactNode, useLayoutEffect, useRef } from "react";
import { type Phase, theScene } from "../liquid/scene.ts";
import type { Route } from "../state/route.ts";
import { FundLine } from "./FundLine.tsx";

/** What stands under a part of the word: who holds what. */
export interface Caption {
  label: ReactNode;
  value: ReactNode;
}

interface HeadProps {
  route: Route;
  /** Left of the gate, the gate (the vault), right of it. */
  captions: readonly [Caption, Caption, Caption];
  /** The sentence on the left and what to do next to it. */
  children: ReactNode;
}

interface StageProps extends HeadProps {
  /** Where the transaction is. The liquid follows it: the gate opens at `done`, once the network confirmed. */
  phase: Phase;
}

function Captions({ captions }: Pick<HeadProps, "captions">) {
  return (
    <div className="under">
      {captions.map(({ label, value }, index) => (
        <div key={index}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  );
}

/** The first screen of a page: a sentence, one button, and the vault as a gate between fund shares and cash. */
export function Stage({ route, phase, captions, children }: StageProps) {
  const kind = route === "home" ? "home" : "action";
  const section = useRef<HTMLElement>(null);
  const shown = useRef(phase);
  useLayoutEffect(() => {
    const stage = section.current;
    if (!stage) return;
    const scene = theScene();
    scene.enter(stage, kind, shown.current);
    return () => scene.leave(stage);
  }, [kind]);
  useLayoutEffect(() => {
    shown.current = phase;
    theScene().setPhase(phase);
  }, [phase]);
  return (
    <section className={`stage ${kind}`} data-phase={phase} ref={section}>
      <div className="air">{children}</div>
      <div className="machine" />
      <Captions captions={captions} />
      <FundLine route={route} />
    </section>
  );
}

/** The same opening without the moving picture, for the pages where nothing goes through the gate. `level` stands on the line. */
export function Head({ route, captions, children, level }: HeadProps & { level?: ReactNode }) {
  return (
    <section className="stage flat">
      <div className="air">{children}</div>
      <div className="level">{level}</div>
      <Captions captions={captions} />
      <FundLine route={route} />
    </section>
  );
}
