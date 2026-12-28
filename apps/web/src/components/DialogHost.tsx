import { useActions, useGameState } from '../state/GameProvider';
import { Modal } from './Modal';
import { PlayerPanel } from './PlayerPanel';
import { ReportForm } from './ReportForm';

/** The one place dialogs are drawn. It sits outside the screens, so the next song does not close a half-filled report. */
export function DialogHost() {
  const { dialog, room } = useGameState();
  const { closeDialog } = useActions();
  if (!dialog) return null;

  if (dialog.kind === 'song') {
    return (
      <Modal key={dialog.songId} title={`Report ${dialog.title}`} onClose={closeDialog}>
        <ReportForm target={{ kind: 'song', songId: dialog.songId }} onClose={closeDialog} />
      </Modal>
    );
  }
  const player = room?.players.find((p) => p.id === dialog.playerId);
  if (!room || !player) return null;
  const reporting = dialog.kind === 'reportPlayer';
  return (
    <Modal key={player.id} title={reporting ? `Report ${player.name}` : player.name} onClose={closeDialog}>
      {reporting ? (
        <ReportForm target={{ kind: 'player', playerId: player.id }} onClose={closeDialog} />
      ) : (
        <PlayerPanel player={player} room={room} onClose={closeDialog} />
      )}
    </Modal>
  );
}
