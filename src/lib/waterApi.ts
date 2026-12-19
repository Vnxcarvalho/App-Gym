import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "./firebase";

export type WaterLog = {
  id: string;
  loggedAt: string; // YYYY-MM-DD (data local de quem registrou)
  amountMl: number;
  createdAt: string;
};

export const DEFAULT_WATER_GOAL_ML = 2000;

const logsCollection = (userId: string) => collection(db, "profiles", userId, "water_logs");

// Data local no formato YYYY-MM-DD (toISOString usaria UTC e viraria o dia
// antes da hora em fusos como o do Brasil).
export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function fetchWaterGoal(userId: string): Promise<number> {
  const snap = await getDoc(doc(db, "profiles", userId));
  return snap.data()?.waterGoalMl ?? DEFAULT_WATER_GOAL_ML;
}

export async function updateWaterGoal(userId: string, goalMl: number): Promise<void> {
  if (!Number.isFinite(goalMl) || goalMl < 100 || goalMl > 20000) {
    throw new Error("A meta precisa ficar entre 100 ml e 20.000 ml.");
  }
  await updateDoc(doc(db, "profiles", userId), {
    waterGoalMl: Math.round(goalMl),
    updatedAt: new Date().toISOString(),
  });
}

// Registros dos últimos `days` dias (inclui hoje), do mais novo pro mais antigo.
export async function fetchWaterLogs(userId: string, days = 7): Promise<WaterLog[]> {
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));

  const snap = await getDocs(
    query(logsCollection(userId), where("loggedAt", ">=", toLocalDateKey(since)))
  );

  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        loggedAt: data.loggedAt,
        amountMl: data.amountMl,
        createdAt: data.createdAt,
      } as WaterLog;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addWaterLog(userId: string, amountMl: number): Promise<void> {
  if (!Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 5000) {
    throw new Error("Quantidade inválida (máx. 5.000 ml por registro).");
  }
  await addDoc(logsCollection(userId), {
    amountMl: Math.round(amountMl),
    loggedAt: toLocalDateKey(),
    createdAt: new Date().toISOString(),
  });
}

export async function deleteWaterLog(userId: string, logId: string): Promise<void> {
  await deleteDoc(doc(logsCollection(userId), logId));
}
