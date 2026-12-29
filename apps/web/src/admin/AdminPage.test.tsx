import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN_SOURCE_MAX_BYTES, CLIP_LENGTH_MS } from '@tune/shared';
import { AdminPage } from './AdminPage';
import { ADMIN_TOKEN_KEY } from './config';
import { failure, makeReport, makeSong, mockServer } from './test-helpers';

const TOKEN = 'token-1';
const hindi = makeSong({ id: 'song_2', title: 'तारों की बारिश', aliases: ['Taaron'], packs: ['hindi'], hasClip: false, source: null });
const off = makeSong({ id: 'song_3', title: 'Old Song', disabled: true, expired: true });
const songList = { json: { songs: [makeSong(), hindi, off] } };

const createObjectURL = vi.fn(() => 'blob:preview');
const revokeObjectURL = vi.fn();

beforeEach(() => {
  window.sessionStorage.clear();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openLoggedIn(routes: Parameters<typeof mockServer>[0] = {}) {
  window.sessionStorage.setItem(ADMIN_TOKEN_KEY, TOKEN);
  const server = mockServer({ 'GET /songs': songList, ...routes });
  render(<AdminPage />);
  await screen.findByRole('heading', { name: 'Songs' });
  return server;
}

async function openForm(title: string, routes: Parameters<typeof mockServer>[0] = {}) {
  const server = await openLoggedIn(routes);
  await userEvent.click(await screen.findByRole('button', { name: `Edit ${title}` }));
  await screen.findByRole('heading', { name: title });
  return server;
}

const fill = async (label: string, text: string) => {
  const box = screen.getByLabelText(label);
  await userEvent.clear(box);
  if (text) await userEvent.type(box, text);
};

describe('login', () => {
  it('logs in, keeps the token for this tab and sends it as a bearer header', async () => {
    const server = mockServer({ 'POST /login': { json: { token: TOKEN, expiresAt: 1 } }, 'GET /songs': songList });
    render(<AdminPage />);
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    await userEvent.type(password, 'correct horse battery{Enter}');
    expect(await screen.findByText('Paper Moon', { selector: 'p' })).toBeInTheDocument();
    expect(server.sent('POST', '/login')[0]?.body).toEqual({ password: 'correct horse battery' });
    expect(server.sent('GET', '/songs')[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(window.sessionStorage.getItem(ADMIN_TOKEN_KEY)).toBe(TOKEN);
  });

  it.each([
    ['a wrong password', failure(401, 'UNAUTHORIZED'), 'Wrong password. Try again.'],
    ['too many tries', failure(429, 'RATE_LIMITED'), /Wait 15 minutes/],
    ['a server without admin', failure(404, 'Not Found'), /ADMIN_PASSWORD_HASH/],
    ['no connection', new Error('offline'), /did not answer/],
  ])('explains %s', async (_name, reply, message) => {
    mockServer({ 'POST /login': reply });
    render(<AdminPage />);
    await userEvent.type(screen.getByLabelText('Password'), 'nope{Enter}');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message));
    expect(window.sessionStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull();
  });

  it('asks for a password before calling the server', async () => {
    const server = mockServer({});
    render(<AdminPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the admin password.');
    expect(server.calls).toHaveLength(0);
  });

  it('logs out, even when the server does not answer', async () => {
    const server = await openLoggedIn({ 'POST /logout': new Error('offline') });
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByText('You are logged out.')).toBeInTheDocument();
    expect(server.sent('POST', '/logout')[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(window.sessionStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Songs' })).not.toBeInTheDocument();
  });

  it('drops the token on a 401 and keeps the unsaved form for after the next login', async () => {
    const server = await openForm('Paper Moon', {
      'PUT /songs/song_1': failure(401, 'UNAUTHORIZED'),
      'POST /login': { json: { token: 'token-2', expiresAt: 1 } },
    });
    await fill('Title', 'Paper Moon Rider');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your login has ended.'));
    expect(window.sessionStorage.getItem(ADMIN_TOKEN_KEY)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Password'), 'again{Enter}');
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Paper Moon Rider');
    expect(screen.queryByText(/Your login has ended/)).not.toBeInTheDocument();
    expect(server.sent('GET', '/songs').at(-1)?.headers.Authorization).toBe('Bearer token-2');
  });
});

describe('songs', () => {
  it('filters, searches and counts', async () => {
    await openLoggedIn();
    const list = await screen.findByRole('list', { name: 'Songs' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: 'No clip (1)' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('तारों की बारिश', { selector: 'p' })).toHaveAttribute('lang', 'hi');
    await userEvent.click(screen.getByRole('button', { name: 'Rights expired (1)' }));
    expect(within(list).getByText('Old Song', { selector: 'p' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'All (3)' }));
    await userEvent.type(screen.getByLabelText('Search songs'), 'taaron');
    expect(screen.getByText('Showing 1 of 3 songs')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search songs'), 'zzz');
    expect(screen.getByText(/No songs match/)).toBeInTheDocument();
  });

  it('shows which packs are short', async () => {
    await openLoggedIn();
    expect(await screen.findByText('Packs: 2 of 2 have fewer than 50 songs')).toBeInTheDocument();
    const english = within(screen.getByRole('list', { name: 'Songs in each pack', hidden: true })).getByText('english');
    expect(english.parentElement).toHaveTextContent('1 of 2 · too few');
  });

  it('says when there are no songs', async () => {
    await openLoggedIn({ 'GET /songs': { json: { songs: [] } } });
    expect(await screen.findByText(/no songs yet/)).toBeInTheDocument();
  });

  it('offers to try again after a failed load', async () => {
    const server = await openLoggedIn({ 'GET /songs': new Error('offline') });
    expect(await screen.findByText(/The songs did not load/)).toBeInTheDocument();
    server.routes['GET /songs'] = songList;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Paper Moon', { selector: 'p' })).toBeInTheDocument();
  });

  it('disables a song with one press and sends nothing else', async () => {
    const server = await openLoggedIn({ 'PUT /songs/song_1/disabled': { json: makeSong({ disabled: true }) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Disable Paper Moon' }));
    expect(await screen.findByText(/"Paper Moon" is disabled/)).toBeInTheDocument();
    expect(server.sent('PUT', '/songs/song_1/disabled')[0]?.body).toEqual({ disabled: true });
    expect(screen.getByRole('button', { name: 'Enable Paper Moon' })).toBeInTheDocument();
  });

  it('says clearly when a song was not disabled', async () => {
    await openLoggedIn({ 'PUT /songs/song_1/disabled': new Error('offline') });
    await userEvent.click(await screen.findByRole('button', { name: 'Disable Paper Moon' }));
    expect(await screen.findByText(/"Paper Moon" was NOT disabled/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disable Paper Moon' })).toBeEnabled();
  });
});

describe('song form', () => {
  it('creates a song and moves on to its audio', async () => {
    const created = makeSong({ id: 'song_9', title: 'New One', source: null, hasClip: false });
    const server = await openLoggedIn({ 'POST /songs': { status: 201, json: created } });
    await userEvent.click(screen.getByRole('button', { name: 'Add song' }));
    expect(screen.queryByLabelText('Audio file')).not.toBeInTheDocument();
    await fill('Title', 'New One');
    await userEvent.type(screen.getByLabelText('Aliases'), 'New 1{Enter}Nayi');
    await userEvent.type(screen.getByLabelText('Artists'), 'A, B{Enter}C');
    await fill('Language', 'English');
    await fill('Year', '2020');
    await userEvent.click(await screen.findByRole('button', { name: 'hindi' }));
    await fill('Rights holder', 'Me');
    await fill('Contract or licence reference', 'L2');
    await userEvent.click(screen.getByLabelText(/Add it disabled/));
    await userEvent.click(screen.getByRole('button', { name: 'Add song' }));

    expect(await screen.findByText(/Now upload its audio file/)).toBeInTheDocument();
    expect(server.sent('POST', '/songs')[0]?.body).toEqual({
      title: 'New One',
      aliases: ['New 1', 'Nayi'],
      artists: ['A, B', 'C'],
      language: 'English',
      year: 2020,
      packs: ['hindi'],
      clipStart: 0,
      artworkUrl: null,
      youtubeId: null,
      disabled: true,
      rights: { holder: 'Me', reference: 'L2' },
    });
    expect(screen.getByLabelText('Audio file')).toBeInTheDocument();
  });

  it('shows messages beside the fields, focuses the first and sends nothing', async () => {
    const server = await openForm('Paper Moon');
    await fill('Title', '');
    await fill('Year', '12');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const title = screen.getByLabelText('Title');
    expect(title).toHaveFocus();
    expect(title).toBeInvalid();
    expect(title).toHaveAccessibleDescription('Enter the title.');
    expect(screen.getByLabelText('Year')).toHaveAccessibleDescription('Enter a year from 1900.');
    expect(screen.getByText('Not saved. 2 fields need fixing.')).toBeInTheDocument();
    expect(server.sent('PUT', '/songs/song_1')).toHaveLength(0);
    await fill('Title', 'X');
    expect(title).toBeValid();
  });

  it('says before and after that a changed start cuts a new clip', async () => {
    const server = await openForm('Paper Moon', { 'PUT /songs/song_1': { json: makeSong({ clipStart: 42.5 }) } });
    expect(screen.queryByText(/Saving will cut a new clip/)).not.toBeInTheDocument();
    await fill('Clip start, in seconds', '42.5');
    expect(screen.getByText(/from 12 s to 42.5 s. Saving will cut a new clip/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save and cut a new clip' }));
    expect(await screen.findByText('Saved. A new clip was cut, starting at 42.5 s.')).toBeInTheDocument();
    expect(server.sent('PUT', '/songs/song_1')[0]?.body).toMatchObject({ clipStart: 42.5 });
    expect(screen.getByText('No unsaved changes')).toBeInTheDocument();
  });

  it.each([
    [409, 'NO_SOURCE', /Upload the audio file, then try again/],
    [422, 'CLIP_FAILED', /No clip could be cut/],
    [404, 'NOT_FOUND', /not on the server any more/],
    [400, 'INVALID', /It said: server text/],
    [500, 'INTERNAL', /Something went wrong on the server/],
  ])('explains a %d %s from a save and keeps the changes', async (status, code, message) => {
    await openForm('Paper Moon', { 'PUT /songs/song_1': failure(status, code) });
    await fill('Clip start, in seconds', '20');
    await userEvent.click(screen.getByRole('button', { name: 'Save and cut a new clip' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Clip start, in seconds')).toHaveValue(20);
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('asks before leaving with unsaved changes', async () => {
    await openForm('Paper Moon');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const unload = () => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(unload()).toBe(false);
    await fill('Title', 'Changed');
    expect(unload()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Back to songs' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Title')).toHaveValue('Changed');
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(screen.getByLabelText('Title')).toHaveValue('Changed');
    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Back to songs' }));
    expect(await screen.findByRole('heading', { name: 'Songs' })).toBeInTheDocument();
    expect(unload()).toBe(false);
  });

  it('disables from the form at once and keeps unsaved text out of it', async () => {
    const server = await openForm('Paper Moon', { 'PUT /songs/song_1/disabled': { json: makeSong({ disabled: true }) } });
    await fill('Title', 'Half typed');
    await userEvent.click(screen.getByRole('button', { name: 'Disable this song' }));
    expect(await screen.findByRole('button', { name: 'Enable this song' })).toBeInTheDocument();
    expect(server.sent('PUT', '/songs/song_1/disabled')[0]?.body).toEqual({ disabled: true });
    expect(screen.getByLabelText('Title')).toHaveValue('Half typed');
  });
});

describe('audio', () => {
  const pick = (file: File) => userEvent.upload(screen.getByLabelText('Replace the audio file'), file, { applyAccept: false });
  const big = () => {
    const file = new File(['x'], 'big.wav');
    Object.defineProperty(file, 'size', { value: ADMIN_SOURCE_MAX_BYTES + 1 });
    return file;
  };

  it('refuses a file that is too large or not audio, before sending it', async () => {
    const server = await openForm('Paper Moon');
    await pick(big());
    expect(screen.getByText(/The limit is 200 MB/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload and cut clip' })).toBeDisabled();
    await pick(new File(['x'], 'cover.png'));
    expect(screen.getByText(/Choose an audio file of type/)).toBeInTheDocument();
    expect(server.calls.filter((c) => c.path.includes('source'))).toHaveLength(0);
  });

  it('uploads the file, shows that it is busy, and reports the new clip', async () => {
    let finish: (v: { json: unknown }) => void = () => undefined;
    const server = await openForm('Paper Moon', {
      'PUT /songs/song_1/source?ext=flac': () => new Promise((resolve) => (finish = resolve)),
    });
    const file = new File(['sound'], 'Take 2.FLAC');
    await pick(file);
    await userEvent.click(screen.getByRole('button', { name: 'Upload and cut clip' }));
    expect(screen.getByRole('button', { name: 'Uploading' })).toBeDisabled();
    expect(screen.getByText(/Keep this page open/)).toBeInTheDocument();
    await act(async () => finish({ json: makeSong() }));
    expect(await screen.findByText('Audio uploaded. A new clip was cut, starting at 12 s.')).toBeInTheDocument();
    const call = server.sent('PUT', '/songs/song_1/source?ext=flac')[0];
    expect(call?.headers['Content-Type']).toBe('application/octet-stream');
    expect(call?.body).toBe(file);
  });

  it('previews the file, sets the start and stops the clip after 30 s', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
      fireEvent.pause(this);
    });
    const server = await openForm('Paper Moon', { 'GET /songs/song_1/source': { blob: new Blob(['x']) } });
    await userEvent.click(screen.getByRole('button', { name: 'Listen to the audio file' }));
    const audio = await screen.findByLabelText<HTMLAudioElement>('The whole audio file');
    expect(audio).toHaveAttribute('src', 'blob:preview');
    expect(server.sent('GET', '/songs/song_1/source')[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);

    audio.currentTime = 61.234;
    await userEvent.click(screen.getByRole('button', { name: 'Use current time as start' }));
    expect(screen.getByLabelText('Clip start, in seconds')).toHaveValue(61.2);

    audio.currentTime = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Play the 30 s clip from here' }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(61.2);
    const end = 61.2 + CLIP_LENGTH_MS / 1000;
    audio.currentTime = end - 1;
    fireEvent.timeUpdate(audio);
    expect(pause).not.toHaveBeenCalled();
    audio.currentTime = end;
    fireEvent.timeUpdate(audio);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Play the 30 s clip from here' })).toBeInTheDocument();
    // Outside the clip, normal listening is not stopped.
    audio.currentTime = end + 5;
    fireEvent.timeUpdate(audio);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('refuses a start that leaves less than 30 s, once the length of the file is known', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const server = await openForm('Paper Moon', {
      'GET /songs/song_1/source': { blob: new Blob(['x']) },
      'PUT /songs/song_1': { json: makeSong({ title: 'Paper Moons' }) },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Listen to the audio file' }));
    const audio = await screen.findByLabelText<HTMLAudioElement>('The whole audio file');
    Object.defineProperty(audio, 'duration', { value: 40 });
    fireEvent.loadedMetadata(audio);
    const start = screen.getByLabelText('Clip start, in seconds');
    const refusal = 'The file ends less than 30 s after this start. Start at 10 s or earlier.';
    // The saved start, 12 s, is already too late. That is shown, and nothing can be cut or played from it.
    expect(start).toHaveAccessibleDescription(expect.stringContaining(refusal));
    await userEvent.click(screen.getByRole('button', { name: 'Play the 30 s clip from here' }));
    expect(play).not.toHaveBeenCalled();

    audio.currentTime = 25;
    await userEvent.click(screen.getByRole('button', { name: 'Use current time as start' }));
    expect(screen.getAllByText(refusal)).toHaveLength(2);
    expect(start).toHaveValue(12);

    await fill('Clip start, in seconds', '15');
    expect(screen.queryByText(/Saving will cut a new clip/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save and cut a new clip' }));
    expect(screen.getByText('Not saved. One field needs fixing.')).toBeInTheDocument();
    expect(start).toHaveFocus();
    expect(server.sent('PUT', '/songs/song_1')).toHaveLength(0);

    // An old clip with a late start does not stop other changes.
    await fill('Clip start, in seconds', '12');
    await fill('Title', 'Paper Moons');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(server.sent('PUT', '/songs/song_1')).toHaveLength(1));
  });

  it('frees the preview when the form closes', async () => {
    await openForm('Paper Moon', { 'GET /songs/song_1/source': { blob: new Blob(['x']) } });
    await userEvent.click(screen.getByRole('button', { name: 'Listen to the audio file' }));
    await screen.findByLabelText('The whole audio file');
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Back to songs' }));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('does not keep a preview that arrives after the form closed', async () => {
    let finish: (v: { blob: Blob }) => void = () => undefined;
    await openForm('Paper Moon', { 'GET /songs/song_1/source': () => new Promise((resolve) => (finish = resolve)) });
    await userEvent.click(screen.getByRole('button', { name: 'Listen to the audio file' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to songs' }));
    await act(async () => finish({ blob: new Blob(['x']) }));
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('explains a missing audio file', async () => {
    await openForm('Paper Moon', { 'GET /songs/song_1/source': failure(409, 'NO_SOURCE') });
    await userEvent.click(screen.getByRole('button', { name: 'Listen to the audio file' }));
    expect(await screen.findByText(/There is no audio file for this song/)).toBeInTheDocument();
  });
});

describe('reports', () => {
  const reports = {
    json: {
      reports: [
        makeReport(),
        makeReport({ id: 'r2', kind: 'player', reason: 'name', songId: null, subject: 'Rude Name' }),
        makeReport({ id: 'r3', subject: 'Done Song', resolved: true, reason: 'clip' }),
      ],
    },
  };
  const open = async (routes: Parameters<typeof mockServer>[0]) => {
    const server = await openLoggedIn(routes);
    await userEvent.click(screen.getByRole('button', { name: 'Reports' }));
    return server;
  };

  it('lists open reports first and marks one as resolved', async () => {
    const server = await open({ 'GET /reports': reports, 'POST /reports/r2/resolve': { status: 204 } });
    expect(await screen.findByText('Player · Offensive name')).toBeInTheDocument();
    expect(screen.getByText('Song · Rights complaint')).toBeInTheDocument();
    expect(screen.queryByText('Done Song')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark resolved Rude Name' }));
    expect(await screen.findByText('The report about "Rude Name" is resolved.')).toBeInTheDocument();
    expect(server.sent('POST', '/reports/r2/resolve')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'All (3)' }));
    expect(screen.getAllByText('Resolved')).toHaveLength(2);
  });

  it('opens the song of a report', async () => {
    await open({ 'GET /reports': reports });
    await userEvent.click(await screen.findByRole('button', { name: 'Edit song Paper Moon' }));
    expect(await screen.findByRole('button', { name: 'Disable this song' })).toBeInTheDocument();
  });

  it('has an empty state and an error state', async () => {
    const server = await open({ 'GET /reports': new Error('offline') });
    expect(await screen.findByText(/The reports did not load/)).toBeInTheDocument();
    server.routes['GET /reports'] = { json: { reports: [] } };
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^No reports/)).toBeInTheDocument();
  });
});
