// lib/notesStorage.ts
//
// Notas locais (estilo app Notas do iOS). Ficam no AsyncStorage, separadas
// por usuário — não dependem de migration no Supabase.
import AsyncStorage from "@react-native-async-storage/async-storage";

export type Note = {
  id: string;
  text: string; // primeira linha = título, resto = corpo (como no iOS)
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
};

const key = (userId: string) => `notes:${userId}`;

export async function loadNotes(userId: string): Promise<Note[]> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    return raw ? (JSON.parse(raw) as Note[]) : [];
  } catch {
    return [];
  }
}

export async function saveNotes(userId: string, notes: Note[]): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), JSON.stringify(notes));
  } catch {
    // armazenamento indisponível — ignora, a nota segue em memória
  }
}

export function noteTitle(text: string): string {
  const first = text.split("\n").find((l) => l.trim().length > 0);
  return first?.trim() || "Nova nota";
}

export function notePreview(text: string): string {
  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  return lines.slice(1).join(" ").trim() || "Sem texto adicional";
}
