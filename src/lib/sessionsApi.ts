import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "./firebase";

// ---------------------------------------------------------
// Sessões de treino — profiles/{uid}/sessions/{sessionId}
//
// Uma sessão fica "aberta" (finishedAt null) do momento em que o usuário
// inicia o treino até apertar Finalizar ou Descartar. Cada série marcada
// como feita é gravada na hora no mapa `sets` do próprio documento da sessão
// — assim, se o usuário sair da tela sem finalizar, o progresso já está salvo
// e a mesma sessão é retomada da próxima vez que esse treino for iniciado.
//
// Documento:
//   workoutId, startedAt (ISO), finishedAt (ISO | null), notes,
//   sets: { [setId]: { workoutExerciseId, exerciseId, exerciseName,
//                      muscleGroup, setNumber, weightKg, reps, createdAt } }
// ---------------------------------------------------------

export type OpenSession = {
  id: string;
  startedAt: string;
};

export type SessionSetRow = {
  id: string;
  workoutExerciseId: string;
  setNumber: number;
  weightKg: number;
  reps: number;
};

export type StoredSessionSet = {
  workoutExerciseId: string;
  exerciseId: string | null;
  exerciseName: string | null;
  muscleGroup: string | null;
  setNumber: number;
  weightKg: number;
  reps: number;
  createdAt: string;
};

export type StoredSession = {
  id: string;
  workoutId: string;
  startedAt: string;
  finishedAt: string | null;
  sets: Record<string, StoredSessionSet>;
};

export type SetExerciseInfo = {
  exerciseId: string;
  name: string;
  muscleGroup: string;
};

export const sessionsCollection = (userId: string) =>
  collection(db, "profiles", userId, "sessions");

const sessionDoc = (userId: string, sessionId: string) =>
  doc(db, "profiles", userId, "sessions", sessionId);

function mapSession(id: string, data: any): StoredSession {
  return {
    id,
    workoutId: data.workoutId,
    startedAt: data.startedAt,
    finishedAt: data.finishedAt ?? null,
    sets: data.sets ?? {},
  };
}

function mapSets(session: StoredSession): SessionSetRow[] {
  return Object.entries(session.sets).map(([id, s]) => ({
    id,
    workoutExerciseId: s.workoutExerciseId,
    setNumber: s.setNumber,
    weightKg: Number(s.weightKg),
    reps: s.reps,
  }));
}

async function fetchWorkoutSessions(userId: string, workoutId: string): Promise<StoredSession[]> {
  const snap = await getDocs(query(sessionsCollection(userId), where("workoutId", "==", workoutId)));
  return snap.docs.map((d) => mapSession(d.id, d.data()));
}

// Todas as sessões do usuário (usado pela progressão de carga e pelo resumo semanal).
export async function fetchAllSessions(userId: string): Promise<StoredSession[]> {
  const snap = await getDocs(sessionsCollection(userId));
  return snap.docs.map((d) => mapSession(d.id, d.data()));
}

export async function getOrCreateOpenSession(
  userId: string,
  workoutId: string
): Promise<OpenSession> {
  const open = (await fetchWorkoutSessions(userId, workoutId))
    .filter((s) => s.finishedAt === null)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

  if (open) return { id: open.id, startedAt: open.startedAt };

  const startedAt = new Date().toISOString();
  const created = await addDoc(sessionsCollection(userId), {
    workoutId,
    startedAt,
    finishedAt: null,
    notes: null,
    sets: {},
  });
  return { id: created.id, startedAt };
}

// Séries da última sessão finalizada desse treino — usadas pra pré-preencher
// carga/reps na sessão atual, já que o "alvo" do template não acompanha a
// progressão real do usuário.
export async function fetchLastFinishedSessionSets(
  userId: string,
  workoutId: string
): Promise<SessionSetRow[]> {
  const last = (await fetchWorkoutSessions(userId, workoutId))
    .filter((s) => s.finishedAt !== null)
    .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))[0];
  return last ? mapSets(last) : [];
}

export async function fetchSessionSets(userId: string, sessionId: string): Promise<SessionSetRow[]> {
  const snap = await getDoc(sessionDoc(userId, sessionId));
  if (!snap.exists()) return [];
  return mapSets(mapSession(snap.id, snap.data()));
}

function newSetId(): string {
  return doc(collection(db, "_ids")).id; // id aleatório gerado localmente
}

export async function addSessionSet(
  userId: string,
  sessionId: string,
  workoutExerciseId: string,
  setNumber: number,
  weightKg: number,
  reps: number,
  exercise?: SetExerciseInfo
): Promise<string> {
  const id = newSetId();
  const row: StoredSessionSet = {
    workoutExerciseId,
    exerciseId: exercise?.exerciseId ?? null,
    exerciseName: exercise?.name ?? null,
    muscleGroup: exercise?.muscleGroup ?? null,
    setNumber,
    weightKg,
    reps,
    createdAt: new Date().toISOString(),
  };
  await updateDoc(sessionDoc(userId, sessionId), { [`sets.${id}`]: row });
  return id;
}

export async function removeSessionSet(
  userId: string,
  sessionId: string,
  setId: string
): Promise<void> {
  await updateDoc(sessionDoc(userId, sessionId), { [`sets.${setId}`]: deleteField() });
}

export async function finishSession(userId: string, sessionId: string): Promise<void> {
  await updateDoc(sessionDoc(userId, sessionId), { finishedAt: new Date().toISOString() });
}

export async function discardSession(userId: string, sessionId: string): Promise<void> {
  await deleteDoc(sessionDoc(userId, sessionId));
}

// Segunda-feira 00:00 (horário local) da semana que contém `d`.
function weekStart(d: Date): Date {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayFromMonday = (date.getDay() + 6) % 7; // 0 = segunda ... 6 = domingo
  date.setDate(date.getDate() - dayFromMonday);
  return date;
}

// Dias distintos (YYYY-MM-DD) com sessão finalizada na semana atual (seg-dom).
export async function fetchWeeklyCompletedDays(userId: string): Promise<string[]> {
  const start = weekStart(new Date());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);

  const snap = await getDocs(
    query(sessionsCollection(userId), where("startedAt", ">=", start.toISOString()))
  );

  const days = snap.docs
    .map((d) => d.data())
    .filter((s) => s.finishedAt && s.startedAt < end.toISOString())
    .map((s) => (s.startedAt as string).slice(0, 10));

  return [...new Set(days)];
}
