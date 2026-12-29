import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { drawScores } from './draw';
import { ShareScores } from './ShareScores';

vi.mock('./draw', () => ({ drawScores: vi.fn() }));

const ranking = [{ playerId: 'a', name: 'Asha', avatar: 1, score: 900, rank: 1 }];
const share = vi.fn<(data: ShareData) => Promise<void>>();
const canShare = vi.fn<(data: ShareData) => boolean>();
const downloads: string[] = [];

beforeEach(() => {
  vi.mocked(drawScores).mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  share.mockReset().mockResolvedValue();
  canShare.mockReset().mockReturnValue(true);
  downloads.length = 0;
  Object.assign(navigator, { share, canShare });
  URL.createObjectURL = vi.fn(() => 'blob:scores');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});
afterEach(() => vi.restoreAllMocks());

const press = async () => {
  render(<ShareScores ranking={ranking} songCount={10} />);
  await userEvent.click(screen.getByRole('button', { name: 'Share scores' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Share scores' })).toBeEnabled());
};

describe('ShareScores', () => {
  it('shares the picture as a PNG file', async () => {
    await press();
    expect(drawScores).toHaveBeenCalledWith(ranking, 10);
    const file = share.mock.calls[0]?.[0].files?.[0];
    expect(file).toMatchObject({ name: 'tune-game-scores.png', type: 'image/png' });
    expect(screen.getByRole('status')).toHaveTextContent('Scores shared.');
    expect(downloads).toEqual([]);
  });

  it('keeps the focus on the button while it works, and does not start twice', async () => {
    let finish: (blob: Blob) => void = () => undefined;
    vi.mocked(drawScores).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<ShareScores ranking={ranking} songCount={10} />);
    await userEvent.click(screen.getByRole('button', { name: 'Share scores' }));
    const button = screen.getByRole('button', { name: 'Making the picture' });
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(drawScores).toHaveBeenCalledTimes(1);
    finish(new Blob(['png'], { type: 'image/png' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share scores' })).toHaveFocus());
  });

  it('saves the file when files cannot be shared', async () => {
    canShare.mockReturnValue(false);
    await press();
    expect(share).not.toHaveBeenCalled();
    expect(downloads).toEqual(['tune-game-scores.png']);
    expect(screen.getByRole('status')).toHaveTextContent('Saved as tune-game-scores.png.');
  });

  it('saves the file in a browser with no share sheet', async () => {
    Object.assign(navigator, { share: undefined, canShare: undefined });
    await press();
    expect(downloads).toEqual(['tune-game-scores.png']);
  });

  it('says nothing when the person closes the share sheet', async () => {
    share.mockRejectedValue(new DOMException('closed', 'AbortError'));
    await press();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(downloads).toEqual([]);
  });

  it('saves the file when the browser refuses the share sheet', async () => {
    share.mockRejectedValue(new DOMException('no gesture', 'NotAllowedError'));
    await press();
    expect(downloads).toEqual(['tune-game-scores.png']);
  });

  it('explains when the picture cannot be made', async () => {
    vi.mocked(drawScores).mockRejectedValue(new Error('no canvas'));
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('The picture could not be made.');
  });
});
