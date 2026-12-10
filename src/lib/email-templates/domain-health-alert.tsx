import React from 'react';
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

interface Props {
  host?: string;
  checkedAt?: string;
  failures?: Array<{ name: string; detail: string; fix: string }>;
}

const styles = {
  body: { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' },
  container: { padding: '28px 25px', maxWidth: '560px' },
  heading: { color: '#111111', fontSize: '22px' },
  text: { color: '#333333', fontSize: '15px', lineHeight: '24px' },
  button: { backgroundColor: '#7c5cff', color: '#ffffff', padding: '12px 22px', borderRadius: '8px', textDecoration: 'none' },
};

const DomainHealthAlert = ({ host = 'Your domain', checkedAt, failures = [] }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{host} failed a domain health check</Preview>
    <Body style={styles.body}>
      <Container style={styles.container}>
        <Text style={styles.text}>Pellux AI</Text>
        <Heading style={styles.heading}>{host}: domain health alert</Heading>
        {checkedAt && <Text style={styles.text}>Checked at {checkedAt} (UTC).</Text>}
        {failures.map((failure) => (
          <Section key={failure.name}>
            <Heading as="h2" style={styles.heading}>{failure.name} failed</Heading>
            <Text style={styles.text}>{failure.detail}</Text>
            <Text style={styles.text}><strong>Suggested fix:</strong> {failure.fix}</Text>
          </Section>
        ))}
        <Button href="https://pelluxai.com/admin" style={styles.button}>Review domain health</Button>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: DomainHealthAlert,
  subject: (data: Record<string, unknown>) => `Pellux AI: ${String(data['host'] || 'Your domain')} health check failed`,
  displayName: 'Domain health alert',
  previewData: { host: 'nameydm.com', checkedAt: '2026-12-04T18:21:00Z', failures: [{ name: 'DNS', detail: 'No A record found.', fix: 'Set the root A records to 104.21.88.86 and 172.67.174.83 at your active DNS provider.' }] },
} satisfies TemplateEntry;