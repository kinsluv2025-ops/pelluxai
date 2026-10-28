import * as React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  code?: string
  purpose?: 'verify' | 'reset'
  appName?: string
  minutes?: number
}

const ProjectCodeEmail = ({ code = '000000', purpose = 'verify', appName = 'your app', minutes = 15 }: Props) => {
  const reset = purpose === 'reset'
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{`Your ${appName} code is ${code}`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>{reset ? 'Reset your password' : 'Confirm your email'}</Heading>
          <Text style={text}>
            {reset
              ? `Use this code to choose a new password for ${appName}.`
              : `Enter this code in ${appName} to finish creating your account.`}
          </Text>
          <Section style={codeBox}>
            <Text style={codeText}>{code}</Text>
          </Section>
          <Text style={muted}>
            {`The code expires in ${minutes} minutes. If you didn't ask for it, you can ignore this email.`}
          </Text>
          <Text style={muted}>Sent by Pellux AI</Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ProjectCodeEmail,
  subject: (d: Record<string, any>) =>
    d['purpose'] === 'reset'
      ? `Your ${d['appName'] ?? 'app'} password reset code`
      : `Your ${d['appName'] ?? 'app'} verification code`,
  displayName: 'Project sign-up / reset code',
  previewData: { code: '482913', purpose: 'verify', appName: 'My App', minutes: 15 },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' }
const container = { padding: '32px 24px', maxWidth: '480px' }
const h1 = { fontSize: '22px', color: '#0b0d12', margin: '0 0 16px' }
const text = { fontSize: '15px', color: '#333a45', lineHeight: '22px' }
const codeBox = { background: '#f2f4f8', borderRadius: '10px', padding: '8px', margin: '20px 0', textAlign: 'center' as const }
const codeText = { fontSize: '32px', letterSpacing: '8px', fontWeight: 700, color: '#0b0d12', margin: '8px 0' }
const muted = { fontSize: '13px', color: '#7a8190', lineHeight: '20px' }
