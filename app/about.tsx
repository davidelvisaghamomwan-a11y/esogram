import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { Head } from 'expo-router/head';

const features = [
  ['Photos and videos', 'Share moments with your community.'],
  ['Stories and Reels', 'Create short-form and temporary visual updates.'],
  ['Profiles and discovery', 'Find people, explore content and follow creators.'],
  ['Direct messaging', 'Connect through private conversations and shared media.'],
  ['Live experiences', 'Join creators and communities in real time.'],
];

export default function AboutEsogram() {
  return (
    <>
      <Head>
        <title>About Esogram — Social Photos, Videos, Stories &amp; Reels</title>
        <meta name="description" content="Learn about Esogram, the social networking app for sharing photos, videos, Stories and Reels, discovering creators and connecting through messages." />
        <meta name="robots" content="index,follow,max-image-preview:large" />
        <link rel="canonical" href="https://esogram.com/about" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Esogram" />
        <meta property="og:title" content="About Esogram — Social Photos, Videos, Stories &amp; Reels" />
        <meta property="og:description" content="Learn about Esogram, the social networking app for sharing photos, videos, Stories and Reels, discovering creators and connecting through messages." />
        <meta property="og:url" content="https://esogram.com/about" />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content="About Esogram — Social Photos, Videos, Stories &amp; Reels" />
        <meta name="twitter:description" content="Learn about Esogram, the social networking app for sharing photos, videos, Stories and Reels, discovering creators and connecting through messages." />
      </Head>
      <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.container}>
        <Text style={styles.eyebrow}>ABOUT THE PLATFORM</Text>
        <Text style={styles.title}>Meet Esogram</Text>
        <Text style={styles.lead}>
          Esogram is a social networking app where people share photos, videos,
          Stories and Reels, discover creators, and stay connected.
        </Text>

        <Text style={styles.sectionTitle}>What you can do on Esogram</Text>
        {features.map(([title, detail]) => (
          <View key={title} style={styles.feature}>
            <Text style={styles.featureTitle}>{title}</Text>
            <Text style={styles.detail}>{detail}</Text>
          </View>
        ))}

        <View style={styles.ownerCard}>
          <Text style={styles.ownerLabel}>OWNER</Text>
          <Text style={styles.ownerName}>David Elvis Aghamomwan</Text>
          <Text style={styles.detail}>
            Esogram is owned by David Elvis Aghamomwan.
          </Text>
        </View>

        <Text style={styles.footer}>
          Official website: esogram.com
        </Text>
        <Link href="/" style={styles.link}>Go to Esogram</Link>
      </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: '#09090f', paddingVertical: 56, paddingHorizontal: 22 },
  container: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: 18 },
  eyebrow: { color: '#b8a5ff', fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: '#ffffff', fontSize: 42, lineHeight: 48, fontWeight: '800' },
  lead: { color: '#dedee8', fontSize: 18, lineHeight: 29 },
  sectionTitle: { color: '#ffffff', fontSize: 23, fontWeight: '800', marginTop: 16 },
  feature: { borderWidth: 1, borderColor: '#292938', borderRadius: 16, padding: 18, gap: 6 },
  featureTitle: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  detail: { color: '#b8b8c8', fontSize: 15, lineHeight: 23 },
  ownerCard: { backgroundColor: '#171523', borderColor: '#6651a8', borderWidth: 1, borderRadius: 18, padding: 22, gap: 8, marginTop: 14 },
  ownerLabel: { color: '#b8a5ff', fontSize: 11, fontWeight: '800', letterSpacing: 1.8 },
  ownerName: { color: '#ffffff', fontSize: 24, fontWeight: '800' },
  footer: { color: '#9292a5', fontSize: 13, marginTop: 12 },
  link: { color: '#c4b5fd', fontSize: 16, fontWeight: '700', marginTop: 4 },
});
