import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, QueryState, Row, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { openWebsite } from '@/lib/links';
import type { Workspace } from '@/lib/types';

const POLICIES = [
  {
    path: 'leave',
    title: 'Holiday & leave policy',
    detail: 'Leave, weekend make-up days and this year’s holidays',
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
 * Company policies: each company's holiday & leave policy and core
 * principles. They open the website's public pages in the app's browser,
 * which also has Download PDF and Share.
 */
export default function PoliciesScreen() {
  const query = useQuery({
    queryKey: ['workspace'],
    queryFn: () => api<Workspace>('/api/workspace'),
  });
  const companies = (query.data?.companies ?? [])
    .map((c) => c.company)
    .filter((c) => !c.isPersonal)
    .sort((a, b) => a.name.localeCompare(b.name));
  // No company yet: the default policies every company starts with.
  const scopes = companies.length
    ? companies.map((c) => ({ key: c.id, name: c.name, base: `/policies/${c.slug || c.id}` }))
    : [{ key: 'default', name: '', base: '/policies' }];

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
