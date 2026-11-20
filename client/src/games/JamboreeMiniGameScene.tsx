import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  BOARD_GAME_LUMBER_WAVE_MS,
  BOARD_GAME_LUMBER_LOG_START_X,
  BOARD_GAME_LUMBER_LOG_END_X,
  BOARD_GAME_MINIGAME_TUTORIAL_SECONDS,
  BOARD_GAME_FISH_VALUES,
  BOARD_GAME_FISH_REEL_GRACE_MS,
  BOARD_GAME_FISH_TYPES,
  boardGameCharacterLabels,
  type BoardGameView,
} from "@gamenite/shared";
import { jamboreeCharacterColors } from "./jamboreeCharacterColors.ts";

interface SceneProps {
  view: BoardGameView;
  userPlayerIndex: number;
  now: number;
  onFishingTap?: (fish: number | null) => void;
}

const PLAYER_X = [65, 155, 245, 335];
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

function subscribeToMotionPreference(update: () => void) {
  motionPreference.addEventListener("change", update);
  return () => motionPreference.removeEventListener("change", update);
}

function DigTunnel({
  index,
  score,
  character,
  isBot,
}: {
  index: number;
  score: number;
  character: ReactNode;
  isBot: boolean;
}) {
  const [animatedScore, setAnimatedScore] = useState(score);
  const targetScore = useRef(score);
  useEffect(() => {
    targetScore.current = score;
  }, [score]);
  useEffect(() => {
    if (!isBot) return;
    const timer = window.setInterval(() => {
      setAnimatedScore((current) =>
        current < targetScore.current ? current + 1 : targetScore.current,
      );
    }, 140);
    return () => window.clearInterval(timer);
  }, [isBot]);
  const animationScore = isBot ? animatedScore : score;
  const y = index * 45 + 5;
  const tunnelStart = 16;
  const extraScore = Math.max(0, score - 60);
  const depth = 65 + Math.min(score, 60) * 3.5 + (87 * extraScore) / (extraScore + 30);
  const endX = tunnelStart + depth;
  return (
    <g className="jamboreeDigTunnel" data-player={index + 1} data-shown-score={animationScore}>
      <rect
        x={tunnelStart}
        y={y}
        width={depth}
        height="35"
        rx="8"
        fill="#4a3023"
        stroke="#d3a571"
        strokeWidth="2"
        className="jamboreeDigTunnelDepth"
      />
      <path d={`M${tunnelStart + 1} ${y + 28} H${endX - 7}`} stroke="#a57a4d" strokeWidth="3" />
      {endX < 375 && (
        <path
          d={`M${endX + 8} ${y + 8} l6 3 -5 5 m12 6 l-4 4 5 3`}
          fill="none"
          stroke="#d4ab7b"
          strokeWidth="2"
        />
      )}
      <g
        transform={`translate(${endX - 18} ${y + 24}) scale(.48) translate(-${PLAYER_X[index]} -114)`}
      >
        {character}
      </g>
      <g transform={`translate(${endX - 9} ${y + 21})`}>
        <g key={`tool-${animationScore}`} className="jamboreeSceneDigTool">
          <path d="M-5 5 L7 -8" stroke="#70452b" strokeWidth="3" strokeLinecap="round" />
          <path d="M2 -10 Q8 -15 13 -9 L8 -8 L5 -4 Z" fill="#d5ddda" stroke="#667b75" />
        </g>
      </g>
      {score > 0 && (
        <g
          key={`spark-${animationScore}`}
          className="jamboreeSceneSpark"
          transform={`translate(${endX} ${y + 14})`}
        >
          <path d="M0 -8V-3 M3 0H9 M3 -4L7 -7" stroke="#fff1a7" strokeWidth="2" />
        </g>
      )}
    </g>
  );
}

export default function JamboreeMiniGameScene({
  view,
  userPlayerIndex,
  now,
  onFishingTap,
}: SceneProps) {
  const logClipId = useId();
  const reducedMotion = useSyncExternalStore(
    subscribeToMotionPreference,
    () => motionPreference.matches,
  );
  const miniGame = view.miniGame;
  if (!miniGame) return null;
  const kind = miniGame.kind;
  const lumber = miniGame.lumber;
  const characters = view.players.map((player, index) => {
    const x = PLAYER_X[index];
    const y = kind === "digging" ? 114 : kind === "fishing" ? 75 : 126;
    return (
      <g
        key={index}
        className={`jamboreeSceneCharacter jamboreeSceneCharacter-${kind}`}
        transform={`translate(${x} ${y})`}
      >
        <title>
          {boardGameCharacterLabels[player.characterId]} (player {index + 1})
        </title>
        <ellipse cx="0" cy="18" rx="14" ry="4" fill="#263d33" opacity=".25" />
        <path
          d="M-8 9 L-10 17 M8 9 L10 17"
          stroke="#413934"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M-11 0 Q0 -8 11 0 L9 12 H-9 Z"
          className="jamboreeSceneCharacterShirt"
          fill={jamboreeCharacterColors[player.characterId]}
          stroke="#5d4a3c"
          strokeWidth="1.5"
        />
        <circle cy="-11" r="10" fill="#f3c59b" stroke="#805844" strokeWidth="1.3" />
        <path
          d="M-11 -15 Q-8 -25 0 -24 Q9 -24 11 -15 Z"
          fill={jamboreeCharacterColors[player.characterId]}
        />
        <circle cx="3" cy="-12" r="1.2" fill="#3c302c" />
        <text x="0" y="6" textAnchor="middle" fill="white" fontSize="8" fontWeight="bold">
          {index + 1}
        </text>
      </g>
    );
  });

  if (kind === "digging") {
    return (
      <svg
        className="jamboreeScene"
        viewBox="0 0 400 180"
        role="img"
        aria-label="Four players digging through underground tunnels"
      >
        <defs>
          <linearGradient id="digWall" x2="0" y2="1">
            <stop stopColor="#b78a5f" />
            <stop offset="1" stopColor="#70452d" />
          </linearGradient>
        </defs>
        <rect width="400" height="180" fill="url(#digWall)" />
        <path d="M0 0 H28 V180 H0Z" fill="#d2af7c" />
        <path
          d="M0 43 H400 M0 88 H400 M0 133 H400"
          stroke="#573724"
          strokeWidth="3"
          opacity=".35"
        />
        {PLAYER_X.map((_, index) => (
          <DigTunnel
            key={index}
            index={index}
            score={miniGame.scores[index] ?? 0}
            character={characters[index]}
            isBot={view.players[index]?.isBot ?? false}
          />
        ))}
      </svg>
    );
  }

  if (kind === "fishing") {
    const fish = BOARD_GAME_FISH_TYPES.map((type, index) => {
      const elapsed = reducedMotion ? 0 : (now - miniGame.startedAt) / 1000;
      return {
        x: [60, 195, 335][index % 3] + Math.sin(elapsed * (0.8 + index * 0.1) + index) * 23,
        y: (index < 3 ? 129 : 158) + Math.sin(elapsed * 0.7 + index * 2) * 3,
        size: [7, 11, 16][type],
      };
    });
    return (
      <svg
        className="jamboreeScene"
        viewBox="0 0 400 180"
        role="group"
        aria-label="Fishing pond. Select a fish shadow, then tap the water when it bites."
      >
        <rect width="400" height="180" fill="#bce6ed" />
        <path d="M0 80 Q110 60 220 78 T400 74 V180 H0Z" fill="#83b58f" />
        <path d="M0 92 H400 V110 H0Z" fill="#99724e" stroke="#714b32" strokeWidth="3" />
        {characters}
        {PLAYER_X.map((x, index) => {
          return (
            <g key={index}>
              <path
                d={`M${x + 5} 73 Q${x + 20} 33 ${x + 27} 25`}
                fill="none"
                stroke="#695239"
                strokeWidth="3"
              />
            </g>
          );
        })}
        <g className="jamboreeFishingWater" onClick={() => onFishingTap?.(null)}>
          <rect y="110" width="400" height="70" fill="#398db7" />
          <path
            d="M0 127 Q25 119 50 127 T100 127 T150 127 T200 127 T250 127 T300 127 T350 127 T400 127 M0 155 Q25 147 50 155 T100 155 T150 155 T200 155 T250 155 T300 155 T350 155 T400 155"
            fill="none"
            stroke="#bce8ee"
            strokeWidth="2"
            opacity=".65"
          />
          {fish.map((shadow, index) => {
            const ownCast = miniGame.fishing?.casts[userPlayerIndex];
            const owner =
              miniGame.fishing?.casts.findIndex(
                (cast, playerIndex) =>
                  cast?.fish === index &&
                  now <
                    cast.expiresAt +
                      (view.players[playerIndex].isBot ? 0 : BOARD_GAME_FISH_REEL_GRACE_MS),
              ) ?? -1;
            const relevantCasts =
              userPlayerIndex < 0
                ? (miniGame.fishing?.casts ?? [])
                : ownCast?.fish === index
                  ? [ownCast]
                  : [];
            const biting = relevantCasts.some(
              (cast) => cast?.fish === index && now >= cast.biteAt && now < cast.expiresAt,
            );
            return (
              <g
                key={index}
                className={`jamboreeFishShadow${biting ? " is-biting" : ""}`}
                role="button"
                aria-label={`${["Small", "Medium", "Large"][BOARD_GAME_FISH_TYPES[index]]} fish shadow ${index + 1}${owner >= 0 ? `, player ${owner + 1} fishing` : ""}`}
                data-fish={index}
                data-owner={owner >= 0 ? owner + 1 : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  onFishingTap?.(index);
                }}
                transform={`translate(${shadow.x} ${shadow.y})`}
              >
                <ellipse rx={shadow.size + 10} ry="15" fill="transparent" />
                <g className={biting ? "jamboreeFishWiggle" : undefined}>
                  <ellipse rx={shadow.size} ry={shadow.size * 0.4} fill="#164a64" opacity=".8" />
                  <path
                    d={`M${-shadow.size * 0.75} 0 l${-shadow.size * 0.55} ${-shadow.size * 0.4} v${shadow.size * 0.8} z`}
                    fill="#164a64"
                    opacity=".8"
                  />
                </g>
              </g>
            );
          })}
          {PLAYER_X.map((x, index) => {
            const cast = miniGame.fishing?.casts[index];
            const target = cast && now < cast.expiresAt ? fish[cast.fish] : null;
            return (
              target && (
                <path
                  key={index}
                  d={`M${x + 27} 25 Q${x + 39} 56 ${target.x} ${target.y - 7}`}
                  fill="none"
                  stroke="#eff9ef"
                  strokeWidth="1.5"
                  pointerEvents="none"
                />
              )
            );
          })}
          {miniGame.fishing?.casts.map((cast, index) =>
            cast && now < cast.expiresAt ? (
              <g
                key={index}
                data-cast-player={index + 1}
                transform={`translate(${fish[cast.fish].x} ${fish[cast.fish].y - 7})`}
                pointerEvents="none"
              >
                <circle
                  r="5"
                  fill={jamboreeCharacterColors[view.players[index].characterId]}
                  stroke="#fff"
                  strokeWidth={index === userPlayerIndex ? "2.5" : "1"}
                />
                <text y="2.5" textAnchor="middle" fill="#fff" fontSize="7" fontWeight="bold">
                  {index + 1}
                </text>
              </g>
            ) : null,
          )}
        </g>
        {miniGame.fishing?.casts.map((cast, index) => {
          const previous = miniGame.fishing?.feedback[index];
          const outcome =
            cast && now >= cast.expiresAt
              ? { fish: cast.fish, caught: false, at: cast.expiresAt }
              : previous;
          if (!outcome || now < outcome.at || now - outcome.at >= 1500) return null;
          return (
            <g
              key={`${index}-${outcome.at}`}
              className="jamboreeFishCaught"
              data-catch-player={index + 1}
              data-outcome={outcome.caught ? "success" : "failure"}
              pointerEvents="none"
              transform={`translate(${fish[outcome.fish].x + (index - 1.5) * 18} 125)`}
            >
              {outcome.caught && (
                <>
                  <ellipse
                    rx={fish[outcome.fish].size}
                    ry={fish[outcome.fish].size * 0.4}
                    fill="#ffda75"
                    stroke="#765c28"
                  />
                  <path
                    d={`M${-fish[outcome.fish].size * 0.75} 0 l${-fish[outcome.fish].size * 0.55} ${-fish[outcome.fish].size * 0.4} v${fish[outcome.fish].size * 0.8} z`}
                    fill="#ffda75"
                  />
                </>
              )}
              <text
                y="-14"
                textAnchor="middle"
                className={`jamboreeFishFeedback ${outcome.caught ? "is-success" : "is-failure"}`}
              >
                P{index + 1}{" "}
                {outcome.reason === "occupied"
                  ? "Taken"
                  : outcome.caught
                    ? `+${BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[outcome.fish]]}`
                    : "Miss"}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  const waveStart =
    miniGame.startedAt +
    BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000 +
    (lumber?.wave ?? 0) * BOARD_GAME_LUMBER_WAVE_MS;
  const animationTime = Math.min(now, (lumber?.lastUpdateAt ?? now) + 150);
  const progress = Math.max(
    0,
    Math.min(1, (animationTime - waveStart) / BOARD_GAME_LUMBER_WAVE_MS),
  );
  const logX =
    BOARD_GAME_LUMBER_LOG_START_X +
    progress * (BOARD_GAME_LUMBER_LOG_END_X - BOARD_GAME_LUMBER_LOG_START_X);
  const logY = 22 + (miniGame.hazardLane ?? 50) * 1.36;
  const waveElapsed = now - waveStart >= BOARD_GAME_LUMBER_WAVE_MS;
  return (
    <svg
      className="jamboreeScene"
      viewBox="0 0 400 180"
      role="img"
      aria-label="Players dodge logs rolling in from the right and push each other near the edges"
    >
      <rect width="400" height="180" fill="#a9d8c6" />
      <rect
        x="20"
        y="12"
        width="380"
        height="156"
        rx="6"
        fill="#c19a62"
        stroke="#8c6942"
        strokeWidth="3"
      />
      <path d="M20 12 H400 M20 168 H400" stroke="#765338" strokeWidth="5" strokeDasharray="9 5" />
      <path d="M98 13 V167" stroke="#e4c28b" strokeWidth="2" strokeDasharray="5 6" />
      {characters.map((character, index) => {
        const position = lumber?.positions?.[index] ?? [20, 40, 60, 80][index];
        const x = lumber?.horizontalPositions?.[index] ?? 60;
        const y = Math.max(12, Math.min(168, 22 + position * 1.36));
        const alive = lumber?.alive[index] !== false;
        return (
          <g
            key={index}
            className={`jamboreeLumberPlayer${alive ? "" : " is-out"}`}
            data-player={index + 1}
            data-position={position}
            data-x={x}
            aria-label={`Player ${index + 1}: ${alive ? "alive" : "out"}`}
            transform={`translate(${x} ${y}) scale(.55) translate(-${PLAYER_X[index]} -126)`}
          >
            {character}
            {!alive && (
              <path
                d={`M${PLAYER_X[index] - 12} 103 l24 24 m0 -24 l-24 24`}
                stroke="#8d221a"
                strokeWidth="5"
              />
            )}
          </g>
        );
      })}
      <g
        className="jamboreeRollingLog"
        data-wave={lumber?.wave ?? 0}
        visibility={waveElapsed ? "hidden" : "visible"}
        transform={`translate(${logX} ${logY})`}
      >
        <defs>
          <clipPath id={logClipId}>
            <path d="M-10 -14 Q0 -18 10 -14 V14 Q0 18 -10 14 Z" />
          </clipPath>
        </defs>
        <path
          d="M-10 -14 Q-10 -18 0 -18 Q10 -18 10 -14 V14 Q10 18 0 18 Q-10 18 -10 14 Z"
          fill="#c67b3f"
          stroke="#80502d"
          strokeWidth="1.5"
        />
        <g clipPath={`url(#${logClipId})`}>
          <g className="jamboreeLogBark">
            {[-30, -10, 10, 30].map((x) => (
              <g key={x} transform={`translate(${x} 0)`}>
                <path d="M0 -15 Q-4 0 0 15 H6 Q3 0 6 -15 Z" fill="#9e5e32" opacity=".65" />
                <path d="M9 -14 Q6 -2 9 14" fill="none" stroke="#e5a564" strokeWidth="2" />
              </g>
            ))}
          </g>
        </g>
        <ellipse cy="14" rx="10" ry="3.5" fill="#f3c678" stroke="#a76332" strokeWidth="1.5" />
        <ellipse cy="14" rx="6" ry="2" fill="none" stroke="#d99b50" strokeWidth="1" />
        <ellipse cy="-14" rx="10" ry="3.5" fill="#dd9b57" stroke="#a76332" strokeWidth="1.5" />
      </g>
    </svg>
  );
}
