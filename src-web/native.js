// Brücke zu iOS. Im Browser (Entwicklung) gibt es einfache Ersatzwege.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Haptics } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { StatusBar } from '@capacitor/status-bar';
import { dueCountAt } from './domain.js';
import { active } from './store.js';

const N = registerPlugin('PutzPilotNative');
export const native = Capacitor.isNativePlatform();
const quiet = async (f) => { try { return await f(); } catch { return undefined; } };

export const buzz = (on, kind = 'LIGHT') => on && native && quiet(() => (kind === 'SUCCESS' ? Haptics.notification({ type: 'SUCCESS' }) : Haptics.impact({ style: kind })));
export const statusBar = (dark) => native && quiet(() => StatusBar.setStyle({ style: dark ? 'DARK' : 'LIGHT' }));
export const features = async () => (native && (await quiet(() => N.features()))) || { documents: false, biometry: '' };
export const unlock = async () => !native || !!(await quiet(() => N.authenticate({ reason: 'PutzPilot entsperren' })))?.ok;
export const setPrivacy = (on) => native && quiet(() => N.setPrivacy({ on }));
export const scan = async () => (await N.scanDocument()).pages;
export const recognize = async (b64) => (await N.recognize({ data: b64 })).text;

export async function shareFile(name, text, title) {
  if (!native) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name; a.click(); return; }
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
  try { await Share.share({ title, files: [uri] }); } catch (e) { if (!/cancel/i.test(String(e?.message))) throw e; } finally { await quiet(() => Filesystem.deleteFile({ path: name, directory: 'CACHE' })); }
}
export async function savePhoto(id, b64) { const path = `etiketten/${id}.jpg`; await Filesystem.writeFile({ path, data: b64, directory: 'DATA', recursive: true }); return path; }
export const photoUrl = async (path) => (native && path ? quiet(async () => Capacitor.convertFileSrc((await Filesystem.getUri({ path, directory: 'DATA' })).uri)) : undefined);
export const deletePhoto = (path) => native && path && quiet(() => Filesystem.deleteFile({ path, directory: 'DATA' }));
export const deleteAllPhotos = () => native && quiet(() => Filesystem.rmdir({ path: 'etiketten', directory: 'DATA', recursive: true }));

export async function askNotifications() { if (!native) return true; return (await quiet(() => LocalNotifications.requestPermissions()))?.display === 'granted'; }
const TIMER = 900;
export async function planTimer(at, title) {
  if (!native) return; await quiet(() => LocalNotifications.cancel({ notifications: [{ id: TIMER }] }));
  if (at > Date.now()) await quiet(() => LocalNotifications.schedule({ notifications: [{ id: TIMER, title, body: 'Zeit abgelaufen.', schedule: { at: new Date(at) } }] }));
}
/** Plant die nächsten 14 Tage neu. Jede Meldung nennt die dann fälligen Aufgaben, freie Tage bleiben still. */
export async function planReminders(state) {
  if (!native) return; const ids = Array.from({ length: 14 }, (_, i) => ({ id: 100 + i }));
  await quiet(() => LocalNotifications.cancel({ notifications: ids }));
  const { remind, remindHour, pausedSince } = state.settings; if (!remind || pausedSince) return;
  const tasks = active(state).tasks, notifications = [];
  for (const { id } of ids) {
    const at = new Date(); at.setDate(at.getDate() + id - 100); at.setHours(remindHour, 0, 0, 0); if (at <= new Date()) continue;
    const n = dueCountAt(tasks, at.getTime()); if (n) notifications.push({ id, title: n === 1 ? '1 Aufgabe wartet' : `${n} Aufgaben warten`, body: 'Dein Plan für heute steht bereit.', schedule: { at } });
  }
  if (notifications.length) await quiet(() => LocalNotifications.schedule({ notifications }));
}
export const cancelAll = () => native && quiet(async () => { const p = await LocalNotifications.getPending(); if (p.notifications.length) await LocalNotifications.cancel(p); });
