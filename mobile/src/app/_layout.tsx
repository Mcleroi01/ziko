import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.primary,
          headerTitleStyle: { fontWeight: '700', color: colors.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
          headerBackTitle: 'Retour',
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Boutique Kin', headerShown: false }} />
        <Stack.Screen name="products/[id]" options={{ title: 'Fiche produit' }} />
        <Stack.Screen name="checkout/[productId]" options={{ title: 'Commande' }} />
      </Stack>
    </>
  );
}
