// screens/WaterScreen.tsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../constants/theme";
import BarChart, { BarChartDatum } from "../components/BarChart";
import PullIndicator from "../components/PullIndicator";
import { useAdmin } from "../context/AdminContext";
import { useResponsive } from "../hooks/useResponsive";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { Alert } from "../lib/alert";
import {
  DEFAULT_WATER_GOAL_ML,
  WaterLog,
  addWaterLog,
  deleteWaterLog,
  fetchWaterGoal,
  fetchWaterLogs,
  toLocalDateKey,
  updateWaterGoal,
} from "../lib/waterApi";

const QUICK_AMOUNTS = [200, 300, 500, 1000];
const MIN_GOAL_ML = 500;
const MAX_GOAL_ML = 10000;
const MAX_LOG_ML = 5000;

function formatMl(ml: number) {
  return ml >= 1000 ? `${(ml / 1000).toFixed(ml % 100 === 0 ? 1 : 2)} L` : `${ml} ml`;
}

function formatTime(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso)
  );
}

function parseDateOnly(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export default function WaterScreen() {
  const { effectiveUserId } = useAdmin();
  const { isWide, contentMaxWidth } = useResponsive();

  const [goal, setGoal] = useState(DEFAULT_WATER_GOAL_ML);
  const [logs, setLogs] = useState<WaterLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [customAmount, setCustomAmount] = useState("");
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState("");

  const load = useCallback(async () => {
    if (!effectiveUserId) return;
    try {
      const [g, l] = await Promise.all([
        fetchWaterGoal(effectiveUserId),
        fetchWaterLogs(effectiveUserId, 7),
      ]);
      setGoal(g);
      setLogs(l);
    } catch (e: any) {
      Alert.alert("Não foi possível carregar", e?.message ?? "Tente novamente.");
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const { pullAnim, handlers: pullHandlers } = usePullToRefresh(load);

  const today = toLocalDateKey();
  const todayLogs = useMemo(() => logs.filter((l) => l.loggedAt === today), [logs, today]);
  const todayTotal = todayLogs.reduce((sum, l) => sum + l.amountMl, 0);
  const progress = Math.min(1, todayTotal / goal);
  const reached = todayTotal >= goal;
  const remaining = Math.max(0, goal - todayTotal);

  const chartData: BarChartDatum[] = useMemo(() => {
    const days: BarChartDatum[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = toLocalDateKey(d);
      const total = logs.filter((l) => l.loggedAt === key).reduce((s, l) => s + l.amountMl, 0);
      days.push({
        id: key,
        label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
        dateLabel: new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long" }).format(
          parseDateOnly(key)
        ),
        value: Math.round(total / 100) / 10, // litros, 1 casa
      });
    }
    return days;
  }, [logs]);

  async function addAmount(amountMl: number) {
    if (!effectiveUserId || busy) return;
    if (!Number.isFinite(amountMl) || amountMl <= 0 || amountMl > MAX_LOG_ML) {
      Alert.alert("Quantidade inválida", `Informe um valor entre 1 e ${MAX_LOG_ML} ml.`);
      return;
    }
    setBusy(true);
    try {
      await addWaterLog(effectiveUserId, Math.round(amountMl));
      setCustomAmount("");
      await load();
    } catch (e: any) {
      Alert.alert("Não foi possível registrar", e?.message ?? "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function removeLog(log: WaterLog) {
    if (busy || !effectiveUserId) return;
    setBusy(true);
    try {
      await deleteWaterLog(effectiveUserId, log.id);
      await load();
    } catch (e: any) {
      Alert.alert("Não foi possível remover", e?.message ?? "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function saveGoal() {
    if (!effectiveUserId) return;
    const value = Math.round(Number(goalInput.replace(",", ".")));
    if (!Number.isFinite(value) || value < MIN_GOAL_ML || value > MAX_GOAL_ML) {
      Alert.alert("Meta inválida", `Informe um valor entre ${MIN_GOAL_ML} e ${MAX_GOAL_ML} ml.`);
      return;
    }
    setBusy(true);
    try {
      await updateWaterGoal(effectiveUserId, value);
      setGoal(value);
      setEditingGoal(false);
    } catch (e: any) {
      Alert.alert("Não foi possível salvar a meta", e?.message ?? "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const customValue = Number(customAmount.replace(",", "."));

  return (
    <View style={styles.container}>
      <PullIndicator pullAnim={pullAnim} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContentOuter}
        keyboardShouldPersistTaps="handled"
        {...pullHandlers}
      >
        <View style={[styles.content, { maxWidth: contentMaxWidth }]}>
          <Text style={styles.screenTitle}>Água</Text>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={COLORS.water} />
            </View>
          ) : (
            <View style={isWide ? styles.cardsRow : styles.cardsColumn}>
              <View style={[isWide && styles.cardFlex, { gap: 20 }]}>
                {/* ---------------- Progresso de hoje ---------------- */}
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardTitle}>Hoje</Text>
                    <Pressable
                      style={styles.goalButton}
                      onPress={() => {
                        setGoalInput(String(goal));
                        setEditingGoal((v) => !v);
                      }}
                      hitSlop={8}
                    >
                      <Ionicons name="flag-outline" size={13} color={COLORS.water} />
                      <Text style={styles.goalButtonText}>Meta {formatMl(goal)}</Text>
                    </Pressable>
                  </View>

                  <Text style={styles.total}>
                    {todayTotal} <Text style={styles.totalUnit}>ml</Text>
                  </Text>
                  <Text style={[styles.status, reached && { color: COLORS.success }]}>
                    {reached
                      ? "Meta do dia batida!"
                      : `Faltam ${formatMl(remaining)} para a meta`}
                  </Text>

                  <View
                    style={styles.track}
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: goal, now: Math.min(todayTotal, goal) }}
                  >
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${progress * 100}%`,
                          backgroundColor: reached ? COLORS.success : COLORS.water,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.percent}>{Math.round((todayTotal / goal) * 100)}%</Text>

                  {editingGoal && (
                    <View style={styles.goalEditor}>
                      <Text style={styles.label}>Meta diária (ml)</Text>
                      <View style={styles.inputRow}>
                        <TextInput
                          style={styles.input}
                          value={goalInput}
                          onChangeText={setGoalInput}
                          keyboardType="numeric"
                          placeholder="2000"
                          placeholderTextColor={COLORS.textTertiary}
                        />
                        <Pressable
                          style={[styles.primaryButton, busy && { opacity: 0.5 }]}
                          onPress={saveGoal}
                          disabled={busy}
                        >
                          <Text style={styles.primaryButtonText}>Salvar</Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>

                {/* ---------------- Registrar ---------------- */}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Registrar água</Text>
                  <Text style={styles.cardSubtitle}>Toque para somar ao total de hoje.</Text>

                  <View style={styles.quickRow}>
                    {QUICK_AMOUNTS.map((ml) => (
                      <Pressable
                        key={ml}
                        style={[styles.quickButton, busy && { opacity: 0.5 }]}
                        onPress={() => addAmount(ml)}
                        disabled={busy}
                      >
                        <Ionicons name="water" size={16} color={COLORS.water} />
                        <Text style={styles.quickText}>+{ml} ml</Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={[styles.label, { marginTop: 16 }]}>Outra quantidade (ml)</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.input}
                      value={customAmount}
                      onChangeText={setCustomAmount}
                      keyboardType="numeric"
                      placeholder="Ex: 350"
                      placeholderTextColor={COLORS.textTertiary}
                      onSubmitEditing={() => addAmount(customValue)}
                    />
                    <Pressable
                      style={[styles.primaryButton, (busy || !customAmount) && { opacity: 0.5 }]}
                      onPress={() => addAmount(customValue)}
                      disabled={busy || !customAmount}
                    >
                      <Text style={styles.primaryButtonText}>Adicionar</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              <View style={[isWide && styles.cardFlex, { gap: 20 }]}>
                {/* ---------------- Registros de hoje ---------------- */}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Registros de hoje</Text>
                  {todayLogs.length === 0 ? (
                    <Text style={styles.emptyText}>Nenhuma água registrada hoje ainda.</Text>
                  ) : (
                    <View style={{ marginTop: 8 }}>
                      {todayLogs.map((log) => (
                        <View key={log.id} style={styles.logRow}>
                          <Ionicons name="water-outline" size={16} color={COLORS.water} />
                          <Text style={styles.logAmount}>{log.amountMl} ml</Text>
                          <Text style={styles.logTime}>{formatTime(log.createdAt)}</Text>
                          <Pressable
                            onPress={() => removeLog(log)}
                            hitSlop={10}
                            disabled={busy}
                            accessibilityLabel="Remover registro"
                          >
                            <Ionicons name="trash-outline" size={16} color={COLORS.textTertiary} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                {/* ---------------- Últimos 7 dias ---------------- */}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Últimos 7 dias</Text>
                  <Text style={styles.cardSubtitle}>Total de água por dia, em litros.</Text>
                  <BarChart data={chartData} unit="L" color={COLORS.water} />
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContentOuter: { alignItems: "center" },
  content: { width: "100%", padding: 24, paddingBottom: 48, gap: 20 },
  screenTitle: { fontSize: 24, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 4 },
  loading: { height: 200, alignItems: "center", justifyContent: "center" },
  cardsRow: { flexDirection: "row", gap: 20, alignItems: "flex-start" },
  cardsColumn: { gap: 20 },
  cardFlex: { flex: 1 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontSize: 15, fontWeight: "700", color: COLORS.textPrimary },
  cardSubtitle: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4, marginBottom: 14 },
  goalButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.waterMuted,
  },
  goalButtonText: { fontSize: 11, fontWeight: "700", color: COLORS.water },
  total: { fontSize: 36, fontWeight: "700", color: COLORS.textPrimary, marginTop: 12 },
  totalUnit: { fontSize: 16, fontWeight: "600", color: COLORS.textSecondary },
  status: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2, marginBottom: 14 },
  track: {
    height: 10,
    borderRadius: 999,
    backgroundColor: COLORS.hairline,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: 999 },
  percent: { fontSize: 11, color: COLORS.textTertiary, marginTop: 6, textAlign: "right" },
  goalEditor: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: COLORS.border },
  label: { fontSize: 11, color: COLORS.textSecondary, marginBottom: 6 },
  inputRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  input: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  primaryButton: {
    backgroundColor: COLORS.water,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  primaryButtonText: { fontSize: 13, fontWeight: "700", color: "#0A1520" },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickText: { fontSize: 13, fontWeight: "600", color: COLORS.textPrimary },
  emptyText: { fontSize: 12, color: COLORS.textSecondary, marginTop: 8 },
  logRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  logAmount: { flex: 1, fontSize: 14, fontWeight: "600", color: COLORS.textPrimary },
  logTime: { fontSize: 12, color: COLORS.textTertiary },
});
