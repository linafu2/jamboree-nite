import useNewGameForm from "../hooks/useNewGameForm.ts";
import { BOARD_GAME_LOBBY_GAMES, gameNames, LISTED_GAMES } from "../util/consts.ts";

export default function NewGame() {
  const {
    gameKey,
    rounds,
    botCount,
    handleInputChange,
    handleRoundsChange,
    handleBotCountChange,
    err,
    handleSubmit,
  } = useNewGameForm();

  return (
    <form className="content spacedSection" onSubmit={handleSubmit}>
      <h2>Create new game</h2>
      <div>
        <select value={gameKey} aria-label="Game selection" onChange={(e) => handleInputChange(e)}>
          <option value="">— Select a game —</option>
          {LISTED_GAMES.map((key) => (
            <option key={key} value={key}>
              {gameNames[key]}
            </option>
          ))}
        </select>
      </div>
      {gameKey !== "" && BOARD_GAME_LOBBY_GAMES.includes(gameKey) && (
        <>
          <label>
            Rounds
            <select aria-label="Number of rounds" value={rounds} onChange={handleRoundsChange}>
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
            </select>
          </label>
          <label>
            Bots
            <select aria-label="Number of bots" value={botCount} onChange={handleBotCountChange}>
              <option value={0}>No bots</option>
              <option value={1}>1 bot</option>
              <option value={2}>2 bots</option>
              <option value={3}>3 bots</option>
            </select>
          </label>
        </>
      )}
      {err && <p className="error-message">{err}</p>}
      <div>
        <button className="primary narrow">Create New Game</button>
      </div>
    </form>
  );
}
