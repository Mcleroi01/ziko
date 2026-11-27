import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: colors.onPrimary,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.background },
          headerBackTitle: 'Retour',
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Boutique Kin' }} />
        <Stack.Screen name="products/[id]" options={{ title: 'Produit' }} />
        <Stack.Screen name="checkout/[productId]" options={{ title: 'Commande' }} />
      </Stack>
    </>
  );
}
