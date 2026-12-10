import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, QueryState, Row, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { openWebsite } from '@/lib/links';
import { usePolicyScopes } from '@/lib/policies';

const POLICIES = [
  {
    path: 'leave',
    title: 'Holiday & leave policy',
    detail: 'How leave works and weekend make-up days',
    icon: 'doc',
  },
  {
    path: 'holidays',
    title: 'Holidays',
    detail: 'This year’s days off, and plan a month',
    icon: 'calendar',
  },
  {
    path: 'principles',
    title: 'Core principles',
    detail: 'The dreams and the principles we work by',
    icon: 'sparkles',
  },
] as const;

/**
 * Company policies: each company's holiday & leave policy, holidays and
 * core principles. They open the website's pages in the app's browser,
 * which also has Download PDF and Share.
 */
export default function PoliciesScreen() {
  const { query, scopes } = usePolicyScopes();

  return (
    <Screen edgeTop={false} contentContainerStyle={styles.screen}>
      <QueryState
        loading={query.isPending}
        error={query.data ? null : query.error}
        onRetry={() => void query.refetch()}
        what="your companies"
      />
      {query.data
        ? scopes.map((s) => (
            <View key={s.key} style={styles.group}>
              {scopes.length > 1 ? <SectionTitle title={s.name} /> : null}
              <Card style={styles.card}>
                {POLICIES.map((p) => (
                  <Row
                    key={p.path}
                    icon={p.icon}
                    title={p.title}
                    detail={p.detail}
                    chevron
                    onPress={() => void openWebsite(`${s.base}/${p.path}`)}
                  />
                ))}
              </Card>
            </View>
          ))
        : null}
      {query.data ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
          Each page has Download PDF and Share at the top.
        </ThemedText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { gap: Spacing.four },
  group: { gap: Spacing.two },
  card: { paddingVertical: 0 },
  note: { textAlign: 'center' },
});
