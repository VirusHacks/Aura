import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from "react-native";
import { AuthError } from "@/lib/auth";
import { accounts, signIn } from "@/state/auth";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AuraMark } from "@/ui/AuraMark";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { StackHeader } from "@/ui/StackHeader";
import { Txt } from "@/ui/Txt";

type Step = "sign-in" | "sign-up" | "confirm";

const TITLES: Record<Step, string> = { "sign-in": "Sign in to Aura", "sign-up": "Create your Aura account", confirm: "Check your email" };

export default function SignInScreen() {
  const { t } = useTheme();
  const [step, setStep] = useState<Step>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (err) {
      setMessage({ text: err instanceof AuthError ? err.message : "Something went wrong. Try again.", error: true });
      if (err instanceof AuthError && err.code === "UserNotConfirmedException") setStep("confirm");
    } finally {
      setBusy(false);
    }
  };

  const done = () => (router.canGoBack() ? router.back() : router.replace("/commute"));

  const input = (props: React.ComponentProps<typeof TextInput>) => (
    <TextInput
      placeholderTextColor={t.faint}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      style={{ height: 48, borderRadius: 12, paddingHorizontal: 14, fontFamily: font.regular, fontSize: 16, color: t.ink, backgroundColor: t.hover, borderWidth: 1, borderColor: t.line }}
    />
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
      <StackHeader title="" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center", gap: 10, marginTop: 4 }}>
          <AuraMark size={52} />
          <Txt variant="heading" style={{ textAlign: "center" }}>
            {TITLES[step]}
          </Txt>
          <Txt tone="muted" style={{ textAlign: "center", paddingHorizontal: 12 }}>
            {step === "confirm" ? `Enter the 6-digit code we sent to ${email.trim() || "your email"}.` : "One account for the app, the website and the watch."}
          </Txt>
        </View>

        <Card style={{ gap: 12 }}>
          {step !== "confirm" ? (
            <>
              <Txt variant="label">Email</Txt>
              {input({ value: email, onChangeText: setEmail, keyboardType: "email-address", autoComplete: "email", textContentType: "emailAddress", placeholder: "you@example.com", accessibilityLabel: "Email" })}
              <Txt variant="label" style={{ marginTop: 4 }}>
                Password
              </Txt>
              {input({ value: password, onChangeText: setPassword, secureTextEntry: true, autoComplete: step === "sign-up" ? "new-password" : "current-password", placeholder: step === "sign-up" ? "10+ characters, upper & lower case, a digit" : "Your password", accessibilityLabel: "Password" })}
            </>
          ) : (
            <>
              <Txt variant="label">Confirmation code</Txt>
              {input({ value: code, onChangeText: setCode, keyboardType: "number-pad", autoComplete: "one-time-code", placeholder: "123456", accessibilityLabel: "Confirmation code" })}
            </>
          )}

          {message && (
            <Txt variant="small" style={{ color: message.error ? "#e03131" : t.good }}>
              {message.text}
            </Txt>
          )}

          {step === "sign-in" && <Button label="Sign in" busy={busy} disabled={!email || !password} onPress={() => void run(async () => (await signIn(email, password), done()))} />}
          {step === "sign-up" && (
            <Button
              label="Create account"
              busy={busy}
              disabled={!email || !password}
              onPress={() =>
                void run(async () => {
                  await accounts.signUp(email, password);
                  setStep("confirm");
                  setMessage({ text: "We sent you a code.", error: false });
                })
              }
            />
          )}
          {step === "confirm" && (
            <>
              <Button
                label="Confirm and sign in"
                busy={busy}
                disabled={code.trim().length < 6}
                onPress={() =>
                  void run(async () => {
                    await accounts.confirm(email, code);
                    if (password) {
                      await signIn(email, password);
                      done();
                    } else {
                      setStep("sign-in");
                      setMessage({ text: "Email confirmed. Sign in now.", error: false });
                    }
                  })
                }
              />
              <Button label="Send a new code" kind="quiet" disabled={busy} onPress={() => void run(async () => (await accounts.resend(email), setMessage({ text: "New code sent.", error: false })))} />
            </>
          )}
        </Card>

        {step !== "confirm" && (
          <Pressable accessibilityRole="button" onPress={() => (setStep(step === "sign-in" ? "sign-up" : "sign-in"), setMessage(null))} style={{ alignItems: "center", padding: 8 }}>
            <Txt tone="ink2">
              {step === "sign-in" ? "New to Aura? " : "Have an account? "}
              <Txt tone="accent" style={{ fontFamily: font.semibold }}>
                {step === "sign-in" ? "Create an account" : "Sign in"}
              </Txt>
            </Txt>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
