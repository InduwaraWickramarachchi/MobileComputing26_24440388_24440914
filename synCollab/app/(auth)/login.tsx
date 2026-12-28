
import { Link } from 'expo-router';
import { useState } from 'react';
import {
  StyleSheet,
  Pressable,
  Text,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  ActivityIndicator,
} from 'react-native';
import PrimaryTextInput from '../../src/components/PrimaryTextInput';
import {
  EnvelopeSimpleIcon,
  LockSimpleIcon,
} from 'phosphor-react-native';
import { signIn } from '../../src/auth/AuthProvider';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { theme } from '../../src/constants/theme';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const headerHeight = useHeaderHeight();

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Login Error', 'Please enter both email and password.');
      return;
    }

    setLoading(true);

    try {
      const { error } = await signIn(email.trim(), password);

      if (error) {
        Alert.alert('Login Error', error);
      }
    } catch {
      Alert.alert('Login Error', 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior="padding"
      enabled={Platform.OS === 'android'}
      keyboardVerticalOffset={headerHeight}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
      >
        <View style={styles.content}>
          <View style={styles.brandContainer}>
            <Text style={styles.brandName}>SynCollab</Text>
            <Text style={styles.brandCaption}>
              Plan together. Work better together.
            </Text>
          </View>

          <View style={styles.headingContainer}>
            <Text style={styles.title}>Hey, Welcome Back!</Text>
            <Text style={styles.captionText}>
              Please log in to continue to your account.
            </Text>
          </View>

          <View style={styles.form}>
            <PrimaryTextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              keyboardType="email-address"
              autoCapitalize="none"
              leftIcon={EnvelopeSimpleIcon}
            />

            <PrimaryTextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              keyboardType="default"
              secureTextEntry={true}
              leftIcon={LockSimpleIcon}
            />

            <Pressable
              onPress={handleLogin}
              disabled={loading}
              style={({ pressed }) => [
                styles.pressable,
                pressed && !loading && styles.pressed,
                loading && styles.disabledButton,
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Login</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Don't have an account?
            </Text>
            <Link href="/signup" style={styles.link}>
              Sign up
            </Link>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
  },
  content: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: 48,
  },
  brandName: {
    fontSize: 30,
    fontWeight: '700',
    color: '#007AFF',
    letterSpacing: 0.5,
  },
  brandCaption: {
    fontSize: 13,
    color: '#777777',
    marginTop: 6,
  },
  headingContainer: {
    marginBottom: 28,
  },
  title: {
    fontSize: theme.fonts.size.title,
    color: theme.colors.text,
    fontWeight: theme.fonts.weight.semibold,
    marginBottom: 8,
  },
  captionText: {
    fontSize: theme.fonts.size.caption,
    color: '#777777',
    lineHeight: 21,
  },
  form: {
    gap: 16,
  },
  pressable: {
    backgroundColor: '#007AFF',
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    marginTop: 8,
  },
  pressed: {
    opacity: 0.75,
  },
  disabledButton: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 28,
    gap: 5,
  },
  footerText: {
    color: '#777777',
    fontSize: 14,
  },
  link: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
