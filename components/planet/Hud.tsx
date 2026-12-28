"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { person } from "@/lib/content";
import { PLACES, placeOf, type PlaceId } from "@/lib/planet/places";
import { OUTDOORS, roomOf, wordsFor, type Words } from "@/lib/planet/rooms";
import type { Tag } from "./engine/outdoors";
import { ArrowIcon, CheckIcon, CloseIcon, PlacesIcon, SoundIcon } from "./icons";
import { canHold, held, onHold } from "./mouse";
import type { Running } from "./PlanetWalk";
import Touch from "./Touch";

const still = () => () => {};

export default function Hud({ visit, stage, sound }: Running) {
  const view = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const [loud, setLoud] = useState(sound.on);
  const [list, setList] = useState(false);
  const tags = useRef<HTMLDivElement>(null);
  const touch = useSyncExternalStore(still, () => window.matchMedia("(hover: none)").matches, () => false);
  const able = useSyncExternalStore(still, canHold, () => false);
  /** The mouse is the camera right now, so nothing here can be clicked: show the keys instead. */
  const mouse = useSyncExternalStore(onHold, held, () => false);

  useEffect(() => {
    const found: Tag[] = [...(tags.current?.children ?? [])].map((el) => ({ id: (el as HTMLElement).dataset.id as PlaceId, el: el as HTMLElement }));
    stage.outdoors.label(found);
    return () => stage.outdoors.label([]);
  }, [stage]);

  const go = (id: PlaceId) => {
    setList(false);
    visit.goTo(id);
  };

  const { room, stop, at, heading, dark, ride } = view;
  const stops = room ? roomOf(room)!.stops : [];
  const i = stops.findIndex((s) => s.id === stop);
  const words: Words | null = room ? (stop ? wordsFor(room, stop) : null) : at && !heading ? (OUTDOORS[at] ?? null) : null;

  return (
    <>
      <Touch visit={visit} stage={stage} />
      <div ref={tags} className="planet-tags" hidden={!!room || dark}>
        {PLACES.map((p) => (
          <button key={p.id} type="button" data-id={p.id} onClick={() => go(p.id)} tabIndex={-1}>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      <div className="planet-dark" data-on={dark} />

      <header className="planet-top">
        <div className="planet-who">
          <strong className="font-serif">{person.altName}</strong>
          <span>{person.role}</span>
        </div>
        <div className="planet-controls">
          <button
            type="button"
            className="planet-round"
            aria-pressed={loud}
            aria-label="Sound"
            onClick={() => {
              sound.toggle();
              setLoud(sound.on);
            }}
          >
            <SoundIcon on={loud} />
          </button>
          <Link href={room && room !== "about" ? "/site#work" : "/site"} className="planet-quiet">
            Just show me the site
          </Link>
        </div>
      </header>

      <button type="button" className="planet-round planet-list" data-room={!!room} aria-expanded={list} aria-label="Places" onClick={() => setList(!list)}>
        {list ? <CloseIcon /> : <PlacesIcon />}
      </button>
      <nav className="planet-places" data-room={!!room} data-open={list} aria-label="Places">
        <ul>
          {PLACES.map((p, n) => (
            <li key={p.id}>
              <button type="button" onClick={() => go(p.id)} aria-current={room === p.id || at === p.id || undefined}>
                {mouse && <kbd>{n + 1}</kbd>}
                <span>{p.name}</span>
                {view.seen.includes(p.id) && <CheckIcon className="size-4.5" />}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="planet-bottom" hidden={dark}>
        <div aria-live="polite" className="planet-live">
          {words && <Card key={`${room}-${stop}-${at}`} words={words} launch={at === "contact" && !room ? () => visit.launch() : undefined} />}
        </div>
        {room ? (
          <div className="planet-steps">
            <button type="button" className="planet-quiet" onClick={() => visit.leave()}>
              Back outside
            </button>
            <button type="button" className="planet-round" aria-label="Previous stop" disabled={i <= 0} onClick={() => visit.step(-1)}>
              <ArrowIcon back />
            </button>
            <button type="button" className="planet-go" onClick={() => visit.step(1)}>
              {mouse && <kbd>E</kbd>}
              {i === stops.length - 1 ? "Out the back" : "Keep walking"}
              <ArrowIcon className="size-4.5" />
            </button>
          </div>
        ) : ride ? (
          ride === "fly" && (
            <div className="planet-steps">
              <span className="planet-note">{heading ? `Flying to ${placeOf(heading).name}` : touch ? "It's yours. Drag to fly." : "It's yours. Same keys, and Shift is fast."}</span>
              <button type="button" className="planet-go" onClick={() => visit.land()}>
                {mouse && <kbd>E</kbd>}
                Beam me down
              </button>
            </div>
          )
        ) : heading ? (
          <div className="planet-steps">
            <span className="planet-note">Walking to {placeOf(heading).name}</span>
            <button type="button" className="planet-go" onClick={() => visit.jumpTo(heading)}>
              {mouse && <kbd>E</kbd>}
              Skip the walk
            </button>
          </div>
        ) : (
          !view.moved &&
          !words && <p className="planet-note">{touch ? "Drag to walk, or tap where you want to go. Tap the robot to jump." : `Walk with WASD or the arrow keys, Shift to run, Space to jump. ${able ? "Move the mouse to look around, and click to go where you're looking." : "Drag to look around, or click where you want to go."}`}</p>
        )}
        {able && (mouse || view.moved) && <p className="planet-keys">{mouse ? <><kbd>Esc</kbd> gives you the mouse back</> : "Click the view to look around with the mouse"}</p>}
      </div>
    </>
  );
}

function Card({ words, launch }: { words: Words; launch?: () => void }) {
  return (
    <article className="planet-card">
      <header>
        <h2 className="font-display">{words.title}</h2>
        {words.sub && <p>{words.sub}</p>}
      </header>
      <div className="planet-prose">
        {words.lines.length > 2 ? (
          <ul>
            {words.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        ) : (
          words.lines.map((l) => <p key={l}>{l}</p>)
        )}
        {words.tags && <p className="planet-made">Made with {words.tags.join(", ")}</p>}
        {(words.links || launch) && (
          <div className="planet-links">
            {words.links?.map((l) =>
              l.href.startsWith("mailto:") ? (
                <a key={l.href} href={l.href}>
                  {l.label}
                </a>
              ) : (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
                  {l.label}
                </a>
              ),
            )}
            {launch && (
              <button type="button" onClick={launch}>
                Launch the rocket
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
