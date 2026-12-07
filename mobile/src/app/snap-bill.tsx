import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Field, Notice, QueryState, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { messageOf } from '@/lib/api';
import {
  budgetCheck,
  readBill,
  saveExpense,
  type StoredBill,
  uploadBill,
  useBudgetCategories,
  useOwnedCompanies,
} from '@/lib/budget';
import { useCompany } from '@/lib/company';
import { addDays, todayKey } from '@/lib/dates';

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/*
 * Snap a bill for the company budget: take or pick a photo, Claude reads
 * it and fills in what it can, the owner checks and saves. The same expense
 * as Budget > Add an expense on the website, with the photo as its bill.
 */
export default function SnapBillScreen() {
  const theme = useTheme();
  const owned = useOwnedCompanies();
  const { company: current } = useCompany();
  const companies = owned.data ?? [];
  const [companyId, setCompanyId] = useState<string | null>(null);
  const picked =
    companies.find((c) => c.id === companyId) ??
    companies.find((c) => c.id === current?.id) ??
    companies[0] ??
    null;
  const cats = useBudgetCategories(picked?.id ?? null);

  const [photo, setPhoto] = useState<string | null>(null);
  const [bill, setBill] = useState<StoredBill | null>(null);
  const [step, setStep] = useState<'idle' | 'uploading' | 'reading'>('idle');
  const [read, setRead] = useState(false);
  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [spentOn, setSpentOn] = useState(todayKey());
  // A category belongs to the company it was picked in.
  const [choice, setChoice] = useState<{ companyId: string; categoryId: string } | null>(null);
  const categoryId = choice && choice.companyId === picked?.id ? choice.categoryId : null;
  const setCategoryId = (id: string) => picked && setChoice({ companyId: picked.id, categoryId: id });
  const [saving, setSaving] = useState(false);
  const [check, setCheck] = useState<{ key: string; text: string | null } | null>(null);

  // What is left of the category's plan for that month, after this.
  const checkKey =
    picked && categoryId && Number(amount) > 0 && isDay(spentOn)
      ? `${picked.id}|${categoryId}|${spentOn}|${Number(amount)}`
      : null;
  useEffect(() => {
    if (!checkKey) return;
    const [company, category, day, n] = checkKey.split('|');
    let live = true;
    const timer = setTimeout(() => {
      budgetCheck(company, category, day, Number(n))
        .then((c) => {
          if (!live) return;
          setCheck({
            key: checkKey,
            text:
              !c || !c.planned
                ? null
                : c.left < 0
                  ? `This puts ${c.name} ${rupees(-c.left)} over its plan for the month.`
                  : `${c.name}: ${rupees(c.left)} left of ${rupees(c.planned)} planned this month, after this.`,
          });
        })
        .catch(() => live && setCheck({ key: checkKey, text: null }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [checkKey]);
  const left = check && check.key === checkKey ? check.text : null;

  if (owned.isLoading || owned.error)
    return (
      <Screen edgeTop={false}>
        <QueryState
          loading={owned.isLoading}
          error={owned.error}
          onRetry={() => void owned.refetch()}
          what="your companies"
        />
      </Screen>
    );
  if (!picked)
    return (
      <Screen edgeTop={false}>
        <Notice
          title="For company owners"
          body="The budget is kept by a company’s owners. Send the bill to an owner instead."
        />
      </Screen>
    );

  const take = (camera: boolean) => async () => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
    if (camera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera access is off', 'Allow Portal to use the camera in Settings.');
        return;
      }
    }
    const res = camera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    const type = asset.mimeType && asset.mimeType !== 'image/heic' ? asset.mimeType : 'image/jpeg';
    const name = `bill-${todayKey()}.${type === 'image/png' ? 'png' : 'jpg'}`;
    setPhoto(asset.uri);
    setBill(null);
    setRead(false);
    setStep('uploading');
    try {
      const stored = await uploadBill(picked.id, { uri: asset.uri, name, type });
      setBill(stored);
      if (cats.data?.canReadBills) {
        setStep('reading');
        const r = await readBill(picked.id, stored).catch(() => null);
        if (r) {
          if (r.title) setTitle(r.title);
          if (r.vendor) setVendor(r.vendor);
          if (r.amount && (!r.currency || r.currency === 'INR')) setAmount(String(r.amount));
          if (r.spentOn && r.spentOn <= todayKey()) setSpentOn(r.spentOn);
          if (r.categoryId) setCategoryId(r.categoryId);
          setRead(true);
          if (r.amount && r.currency && r.currency !== 'INR')
            Alert.alert(
              `The bill is in ${r.currency}`,
              `It says ${r.amount}. Enter the rupees that left the bank.`,
            );
        }
      }
    } catch (e) {
      setPhoto(null);
      Alert.alert('Couldn’t add the photo', messageOf(e));
    } finally {
      setStep('idle');
    }
  };

  const ready = !!title.trim() && Number(amount) > 0 && isDay(spentOn) && !!categoryId && step === 'idle';

  const save = async () => {
    if (!ready || !categoryId) return;
    setSaving(true);
    try {
      await saveExpense(picked.id, {
        title: title.trim(),
        amount: Number(amount),
        spentOn,
        categoryId,
        vendor: vendor.trim(),
        bill,
        readFromBill: read,
      });
      Alert.alert('Added', `${title.trim()}, ${rupees(Number(amount))}, is on ${picked.name}’s budget.`);
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t add it', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edgeTop={false}>
      {companies.length > 1 ? (
        <View style={styles.chips}>
          {companies.map((c) => (
            <Chip key={c.id} label={c.name} selected={c.id === picked.id} onPress={() => setCompanyId(c.id)} />
          ))}
        </View>
      ) : null}

      <Card style={styles.photoCard}>
        {photo ? (
          <View>
            <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" />
            {step !== 'idle' ? (
              <View style={[styles.overlay, { backgroundColor: theme.background + 'cc' }]}>
                <ActivityIndicator color={theme.text} />
                <ThemedText type="smallBold">
                  {step === 'uploading' ? 'Adding the photo…' : 'Reading the bill…'}
                </ThemedText>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.empty}>
            <Icon name="receipt" size={34} color={theme.textSecondary} />
            <ThemedText themeColor="textSecondary" style={styles.center}>
              {cats.data?.canReadBills
                ? 'Take a photo of the bill. Claude reads it and fills in the rest.'
                : 'Take a photo of the bill to keep with the expense.'}
            </ThemedText>
          </View>
        )}
        <View style={styles.buttons}>
          <Button
            title={photo ? 'Retake' : 'Take a photo'}
            icon={<Icon name="camera2" size={16} color={theme.onAccent} />}
            onPress={take(true)}
            disabled={step !== 'idle'}
            style={styles.flex}
          />
          <Button title="Choose" kind="secondary" onPress={take(false)} disabled={step !== 'idle'} style={styles.flex} />
        </View>
        {read ? (
          <ThemedText type="small" themeColor="textSecondary">
            Filled in from the bill. Check it before saving.
          </ThemedText>
        ) : null}
      </Card>

      <SectionTitle title="What it was" />
      <Field value={title} onChangeText={setTitle} placeholder="e.g. Team lunch" maxLength={120} />
      <Field value={vendor} onChangeText={setVendor} placeholder="Who was paid (optional)" maxLength={120} />
      <View style={styles.row}>
        <Field
          value={amount}
          onChangeText={(t) => setAmount(t.replace(/[^\d.]/g, ''))}
          placeholder="Amount in ₹"
          keyboardType="decimal-pad"
          style={styles.flex}
        />
        <Field
          value={spentOn}
          onChangeText={setSpentOn}
          placeholder="YYYY-MM-DD"
          maxLength={10}
          style={styles.flex}
        />
      </View>
      <View style={styles.chips}>
        <Chip label="Today" selected={spentOn === todayKey()} onPress={() => setSpentOn(todayKey())} />
        <Chip
          label="Yesterday"
          selected={spentOn === addDays(todayKey(), -1)}
          onPress={() => setSpentOn(addDays(todayKey(), -1))}
        />
      </View>

      <SectionTitle title="Category" />
      {cats.isLoading ? (
        <ActivityIndicator color={theme.textSecondary} />
      ) : (
        <View style={styles.chips}>
          {(cats.data?.categories ?? []).map((c) => (
            <Chip
              key={c.id}
              label={c.parentId ? `· ${c.name}` : c.name}
              selected={c.id === categoryId}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </View>
      )}

      {left ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.left}>
          {left}
        </ThemedText>
      ) : null}

      <Button
        title={Number(amount) > 0 ? `Add ${rupees(Number(amount))}` : 'Add the expense'}
        busy={saving}
        disabled={!ready}
        onPress={save}
        style={styles.save}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginBottom: Spacing.two },
  photoCard: { gap: Spacing.three, marginBottom: Spacing.three },
  photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12 },
  overlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.four },
  buttons: { flexDirection: 'row', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  left: { marginTop: Spacing.two },
  save: { marginTop: Spacing.four },
});
