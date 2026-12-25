import { useCallback, useEffect, useRef, useState } from 'react';
import type { BattleAction, CampaignAction, SaveSnapshot, SaveSummary } from '../game/types';
import { ApiFailure, api } from './api';
import { Lobby } from './components/Lobby';
import { GameView, type ActResult } from './components/GameView';
import { Codex } from './components/Codex';

export function App() {
  const [slots, setSlots] = useState<SaveSummary[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [online, setOnline] = useState(true);
  const [snapshot, setSnapshot] = useState<SaveSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [codexOpen, setCodexOpen] = useState(false);
  const acting = useRef(false);

  const refreshSlots = useCallback(async (silent = false) => {
    if (!silent) setLoadingSlots(true);
    try {
      const res = await api.listSaves();
      setSlots(res.slots); setOnline(true); if (!silent) setLobbyError(null);
    } catch (e) {
      setOnline(false);
      if (!silent) setLobbyError(e instanceof Error ? e.message : '无法读取公共存档');
    } finally { if (!silent) setLoadingSlots(false); }
  }, []);

  useEffect(() => { void refreshSlots(); }, [refreshSlots]);
  useEffect(() => {
    if (snapshot) return;
    const timer = window.setInterval(() => { void refreshSlots(true); }, 7000);
    const onFocus = () => { void refreshSlots(true); };
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [snapshot, refreshSlots]);

  const openSlot = async (slot: number) => {
    if (acting.current) return;
    acting.current = true; setBusy(true); setLobbyError(null);
    try {
      const next = await api.getSave(slot);
      setSnapshot(next); setConflict(null); setOnline(true);
    } catch (e) {
      setLobbyError(e instanceof Error ? e.message : '读取存档失败'); void refreshSlots(true);
    } finally { acting.current = false; setBusy(false); }
  };

  const newGame = async (slot: number, factionId: string, overwrite: boolean) => {
    if (acting.current) return;
    acting.current = true; setBusy(true); setLobbyError(null);
    try {
      const next = await api.newGame(slot, factionId, overwrite);
      setSnapshot(next); setConflict(null); setOnline(true); void refreshSlots(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '立国失败，请重试';
      setLobbyError(msg);
      throw e;
    } finally { acting.current = false; setBusy(false); }
  };

  const act = async (action: CampaignAction | BattleAction): Promise<ActResult> => {
    if (!snapshot || acting.current) return { ok: false, error: '上一道军令尚在传递，请稍候。' };
    acting.current = true; setBusy(true);
    try {
      const next = await api.act(snapshot.slot, snapshot.version, action);
      setSnapshot(next); setConflict(null); setOnline(true); void refreshSlots(true);
      return { ok: true };
    } catch (e) {
      if (e instanceof ApiFailure) {
        if (e.current) { setSnapshot(e.current); setConflict(e.message); }
        return { ok: false, error: e.message };
      }
      return { ok: false, error: e instanceof Error ? e.message : '未知错误，请重试。' };
    } finally { acting.current = false; setBusy(false); }
  };

  const exitToLobby = () => { if (acting.current) return; setSnapshot(null); setConflict(null); void refreshSlots(true); };

  return (
    <>
      {snapshot ? <GameView snapshot={snapshot} busy={busy} conflict={conflict} onAct={act} onExit={exitToLobby} onCodex={() => setCodexOpen(true)} /> : (
        <Lobby slots={slots} loading={loadingSlots} online={online} busy={busy} error={lobbyError} onRefresh={() => void refreshSlots()} onOpen={(slot) => void openSlot(slot)} onNew={newGame} onCodex={() => setCodexOpen(true)} />
      )}
      {codexOpen && <Codex onClose={() => setCodexOpen(false)} />}
    </>
  );
}
