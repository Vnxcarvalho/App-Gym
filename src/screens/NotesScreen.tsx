// screens/NotesScreen.tsx
//
// Notas no estilo do app Notas do iOS: lista agrupada por data (com fixadas
// no topo), busca, e editor de tela cheia onde a 1ª linha vira o título.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  SectionList,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "../constants/theme";
import { Alert } from "../lib/alert";
import { useAuth } from "../context/AuthContext";
import { useResponsive } from "../hooks/useResponsive";
import { Note, loadNotes, saveNotes, noteTitle, notePreview } from "../lib/notesStorage";

const NOTES_YELLOW = "#FFD60A"; // amarelo do app Notas do iOS

function sectionFor(note: Note): string {
  if (note.pinned) return "Fixadas";
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86400000;
  const t = note.updatedAt;
  if (t >= startOfToday.getTime()) return "Hoje";
  if (t >= startOfToday.getTime() - day) return "Ontem";
  if (t >= startOfToday.getTime() - 7 * day) return "Últimos 7 dias";
  if (t >= startOfToday.getTime() - 30 * day) return "Últimos 30 dias";
  return new Intl.DateTimeFormat("pt-BR", { year: "numeric" }).format(new Date(t));
}

function formatShort(ts: number): string {
  const d = new Date(ts);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (ts >= startOfToday.getTime()) {
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(d);
  }
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }).format(d);
}

function formatLong(ts: number): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export default function NotesScreen() {
  const { session } = useAuth();
  const userId = session?.user.id ?? "anon";
  const insets = useSafeAreaInsets();
  const { contentMaxWidth } = useResponsive();

  const [notes, setNotes] = useState<Note[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadNotes(userId).then((n) => {
      if (!alive) return;
      setNotes(n);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  // persiste a cada mudança (depois do carregamento inicial)
  useEffect(() => {
    if (loaded) saveNotes(userId, notes);
  }, [notes, loaded, userId]);

  const openNote = notes.find((n) => n.id === openId) ?? null;

  const createNote = useCallback(() => {
    const now = Date.now();
    const note: Note = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      text: "",
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
    setOpenId(note.id);
  }, []);

  const updateText = useCallback((id: string, text: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, text, updatedAt: Date.now() } : n)));
  }, []);

  const togglePin = useCallback((id: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)));
  }, []);

  const removeNote = useCallback((id: string) => {
    Alert.alert("Apagar nota?", "Essa ação não pode ser desfeita.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: () => {
          setNotes((prev) => prev.filter((n) => n.id !== id));
          setOpenId(null);
        },
      },
    ]);
  }, []);

  // fecha o editor; nota vazia é descartada, como no iOS
  const closeEditor = useCallback(() => {
    setNotes((prev) => prev.filter((n) => n.id !== openId || n.text.trim().length > 0));
    setOpenId(null);
  }, [openId]);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = notes
      .filter((n) => !q || n.text.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const sorted = [...filtered.filter((n) => n.pinned), ...filtered.filter((n) => !n.pinned)];
    const order: string[] = [];
    const map = new Map<string, Note[]>();
    for (const n of sorted) {
      const s = sectionFor(n);
      if (!map.has(s)) {
        map.set(s, []);
        order.push(s);
      }
      map.get(s)!.push(n);
    }
    return order.map((title) => ({ title, data: map.get(title)! }));
  }, [notes, query]);

  const width = { width: "100%" as const, maxWidth: contentMaxWidth, alignSelf: "center" as const };

  // ---------------- Editor ----------------
  if (openNote) {
    return (
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.editorTopBar, { paddingTop: insets.top + 8 }]}>
          <View style={[styles.editorTopInner, width]}>
            <Pressable style={styles.backButton} onPress={closeEditor} hitSlop={8}>
              <Ionicons name="chevron-back" size={26} color={NOTES_YELLOW} />
              <Text style={styles.backText}>Notas</Text>
            </Pressable>
            <View style={styles.editorActions}>
              <Pressable onPress={() => togglePin(openNote.id)} hitSlop={8}>
                <Ionicons
                  name={openNote.pinned ? "pin" : "pin-outline"}
                  size={22}
                  color={NOTES_YELLOW}
                />
              </Pressable>
              <Pressable onPress={() => removeNote(openNote.id)} hitSlop={8}>
                <Ionicons name="trash-outline" size={22} color={NOTES_YELLOW} />
              </Pressable>
              <Pressable onPress={closeEditor} hitSlop={8}>
                <Text style={styles.doneText}>OK</Text>
              </Pressable>
            </View>
          </View>
        </View>
        <View style={[styles.editorBody, width]}>
          <Text style={styles.editorDate}>{formatLong(openNote.updatedAt)}</Text>
          <TextInput
            style={styles.editorInput}
            value={openNote.text}
            onChangeText={(t) => updateText(openNote.id, t)}
            multiline
            autoFocus={openNote.text.length === 0}
            placeholder={"Título\nEscreva sua nota…"}
            placeholderTextColor={COLORS.textTertiary}
            selectionColor={NOTES_YELLOW}
            textAlignVertical="top"
          />
        </View>
      </KeyboardAvoidingView>
    );
  }

  // ---------------- Lista ----------------
  return (
    <View style={styles.screen}>
      <SectionList
        sections={sections}
        keyExtractor={(n) => n.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          { paddingTop: insets.top + 12, paddingBottom: 120, paddingHorizontal: 16 },
          width,
        ]}
        ListHeaderComponent={
          <View>
            <Text style={styles.largeTitle}>Notas</Text>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={16} color={COLORS.textTertiary} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Buscar"
                placeholderTextColor={COLORS.textTertiary}
                selectionColor={NOTES_YELLOW}
                autoCorrect={false}
              />
              {query.length > 0 && (
                <Pressable onPress={() => setQuery("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={COLORS.textTertiary} />
                </Pressable>
              )}
            </View>
          </View>
        }
        ListEmptyComponent={
          loaded ? (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={44} color={COLORS.textTertiary} />
              <Text style={styles.emptyText}>
                {query ? "Nenhuma nota encontrada" : "Nenhuma nota ainda"}
              </Text>
            </View>
          ) : null
        }
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader}>{section.title}</Text>
        )}
        renderItem={({ item, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <Pressable
              onPress={() => setOpenId(item.id)}
              style={({ pressed }) => [
                styles.row,
                first && styles.rowFirst,
                last && styles.rowLast,
                pressed && { backgroundColor: COLORS.border },
              ]}
            >
              <Text style={styles.rowTitle} numberOfLines={1}>
                {noteTitle(item.text)}
              </Text>
              <View style={styles.rowMeta}>
                <Text style={styles.rowDate}>{formatShort(item.updatedAt)}</Text>
                <Text style={styles.rowPreview} numberOfLines={1}>
                  {notePreview(item.text)}
                </Text>
              </View>
              {!last && <View style={styles.separator} />}
            </Pressable>
          );
        }}
      />

      <View style={[styles.footer, { paddingBottom: 8 }]}>
        <Text style={styles.footerCount}>
          {notes.length} {notes.length === 1 ? "Nota" : "Notas"}
        </Text>
        <Pressable style={styles.newButton} onPress={createNote} hitSlop={8}>
          <Ionicons name="create-outline" size={26} color={NOTES_YELLOW} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  largeTitle: { fontSize: 34, fontWeight: "800", color: COLORS.textPrimary, marginBottom: 12 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 16,
    paddingVertical: 0,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.textPrimary,
    marginTop: 16,
    marginBottom: 8,
    marginLeft: 4,
  },
  row: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 2,
  },
  rowFirst: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  rowLast: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  rowTitle: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary },
  rowMeta: { flexDirection: "row", gap: 8 },
  rowDate: { fontSize: 14, color: COLORS.textPrimary },
  rowPreview: { flex: 1, fontSize: 14, color: COLORS.textSecondary },
  separator: {
    position: "absolute",
    left: 16,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.hairline,
  },
  empty: { alignItems: "center", gap: 10, marginTop: 80 },
  emptyText: { fontSize: 16, color: COLORS.textTertiary },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 14,
    paddingHorizontal: 20,
    backgroundColor: COLORS.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.hairline,
  },
  footerCount: { fontSize: 12, color: COLORS.textSecondary },
  newButton: { position: "absolute", right: 20, top: 8 },
  editorTopBar: { backgroundColor: COLORS.background, paddingHorizontal: 12, paddingBottom: 8 },
  editorTopInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backButton: { flexDirection: "row", alignItems: "center" },
  backText: { fontSize: 17, color: NOTES_YELLOW },
  editorActions: { flexDirection: "row", alignItems: "center", gap: 20 },
  doneText: { fontSize: 17, fontWeight: "700", color: NOTES_YELLOW },
  editorBody: { flex: 1, paddingHorizontal: 20 },
  editorDate: {
    textAlign: "center",
    fontSize: 12,
    color: COLORS.textTertiary,
    marginTop: 4,
    marginBottom: 12,
  },
  editorInput: {
    flex: 1,
    fontSize: 17,
    lineHeight: 24,
    color: COLORS.textPrimary,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
});
