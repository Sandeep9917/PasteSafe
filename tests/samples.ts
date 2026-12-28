/**
 * Labelled samples for the accuracy report and unit tests.
 *
 * Every value is made up. Tokens are joined at runtime so that GitHub's secret
 * scanning doesn't block a push of this file.
 */
const token = (...parts: string[]) => parts.join('');

export const FAKE = {
  aws: token('AK', 'IA', 'QX7RT2MNB4VC9LKD'),
  github: token('gh', 'p_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'),
  google: token('AI', 'za', 'SyB3kD9fLm2Qw8Xz7Rt5Yv1Nc4Hj6Pa0EgU'),
  slack: token('xo', 'xb-', '204857193642-kjH7fd92LsPq'),
  stripe: token('sk', '_live_', '9dKf83hLsQ02mZx7Vb41'),
  razorpay: token('rzp', '_live_', 'Kd83hLsQ02mZx7'),
  openai: token('sk', '-proj-', 'T3kd9FjL2mQx84ZvB7nR1cYw'),
  jwt: token('ey', 'JhbGciOiJIUzI1NiJ9', '.ey', 'JzdWIiOiIxMjM0NTYifQ', '.c2lnbmF0dXJlLXZhbHVl'),
  privateKey: token(
    '-----BEGIN RSA PRIV', 'ATE KEY-----\n',
    'MIIEowIBAAKCAQEA7bq0fX3kPz9sLm2Qw8Xz7Rt5Yv1Nc4Hj6Pa0EgUdF\n'.repeat(3),
    '-----END RSA PRIV', 'ATE KEY-----',
  ),
  aadhaar: '2345 6789 0124',
  card: '4111 1111 1111 1111',
};

export interface Sample {
  text: string;
  /** Exact values that should be masked. Empty means the text is safe. */
  expected: string[];
}

export const SAMPLES: Sample[] = [
  // Sensitive
  { text: `aws_access_key_id = ${FAKE.aws}`, expected: [FAKE.aws] },
  { text: `git clone https://${FAKE.github}@github.com/acme/app.git`, expected: [FAKE.github] },
  { text: `const maps = "${FAKE.google}";`, expected: [FAKE.google] },
  { text: `SLACK_BOT=${FAKE.slack}`, expected: [FAKE.slack] },
  { text: `new Stripe("${FAKE.stripe}")`, expected: [FAKE.stripe] },
  { text: `key_id: ${FAKE.razorpay}`, expected: [FAKE.razorpay] },
  { text: `OPENAI_API_KEY=${FAKE.openai}`, expected: [FAKE.openai] },
  { text: `Authorization: Bearer ${FAKE.jwt}`, expected: [FAKE.jwt] },
  { text: `key:\n${FAKE.privateKey}\ndone`, expected: [FAKE.privateKey] },
  { text: 'postgres://admin:hunter22@db.internal:5432/app', expected: ['hunter22'] },
  { text: 'redis://:s3cretPass@cache:6379', expected: ['s3cretPass'] },
  { text: '{"password": "Tr0ub4dor&3xyz"}', expected: ['Tr0ub4dor&3xyz'] },
  { text: "client_secret: 'q8Zr2Lm9Xw4T'", expected: ['q8Zr2Lm9Xw4T'] },
  { text: 'DB_PASSWORD=Winter2026Rain', expected: ['Winter2026Rain'] },
  { text: 'Mail ravi.kumar@acme.in and asha@mail.acme.co.uk', expected: ['ravi.kumar@acme.in', 'asha@mail.acme.co.uk'] },
  { text: 'My PAN is ABCPK1234L.', expected: ['ABCPK1234L'] },
  { text: `Aadhaar: ${FAKE.aadhaar}`, expected: [FAKE.aadhaar] },
  { text: 'Aadhaar 234567890124', expected: ['234567890124'] },
  { text: 'Pay me at ravi.k@okaxis today', expected: ['ravi.k@okaxis'] },
  { text: `Card ${FAKE.card}, exp 12/29`, expected: [FAKE.card] },
  { text: 'Reach me on +91 98765 43210', expected: ['+91 98765 43210'] },
  { text: 'mobile no. 9876543210', expected: ['9876543210'] },
  { text: 'the password is mangotree', expected: ['mangotree'] },
  { text: 'The password for the office wifi is Monsoon#88, ask Asha', expected: ['Monsoon#88'] },
  { text: 'my password was "sunflower" and it leaked', expected: ['sunflower'] },
  { text: 'hey the password is dragonfly, dont share', expected: ['dragonfly'] },
  { text: 'The password was changed to tiger2024x', expected: ['tiger2024x'] },
  { text: '9876543210 is my number', expected: ['9876543210'] },
  { text: 'Ravi Kumar, 98765 43210, Pune', expected: ['98765 43210'] },
  { text: 'Asha (09876543210) will join', expected: ['09876543210'] },
  { text: '{"contactNumber": 9876543210}', expected: ['9876543210'] },
  // Sensitive, but written in a way the rules don't cover
  { text: 'password: correct horse battery staple', expected: ['correct horse battery staple'] },
  { text: 'use mangotree as the password', expected: ['mangotree'] },

  // Safe
  { text: 'The password is incorrect.', expected: [] },
  { text: 'the password is required', expected: [] },
  { text: 'The password is stored in the vault', expected: [] },
  { text: 'password is base64-encoded, not hashed', expected: [] },
  { text: 'The password is 8-16 characters long', expected: [] },
  { text: 'order number is 9876543210', expected: [] },
  { text: 'Invoice #9876543210 is overdue', expected: [] },
  { text: '{"user_id": 9876543210, "orderId": "9876543211"}', expected: [] },
  { text: 'copied 9876543210 bytes for Rs. 9876543210', expected: [] },
  { text: 'ids: 9876543210, 9876543211', expected: [] },
  { text: 'population 7900000000', expected: [] },
  { text: 'https://shop.test/orders/9876543210', expected: [] },
  { text: 'const password = process.env.DB_PASSWORD_V2;', expected: [] },
  { text: 'password: ${{ secrets.DB_PASS_2 }}', expected: [] },
  { text: 'api_key = "your-api-key-123"', expected: [] },
  { text: 'type Login = { password: string; token: string }', expected: [] },
  { text: 'const token = getToken2(user);', expected: [] },
  { text: 'postgres://admin:${DB_PASS}@db:5432/app', expected: [] },
  { text: 'git clone git@github.com:acme/app.git', expected: [] },
  { text: '<img src="logo@2x.png">', expected: [] },
  { text: 'npm install react@19.0.0 @types/node@22.1.0', expected: [] },
  { text: 'Contact user@example.com for the demo', expected: [] },
  { text: 'commit 3f2a9c1d5e7b8a0f4c6d2e1b9a7f5c3d8e0b6a4f', expected: [] },
  { text: 'id: 550e8400-e29b-41d4-a716-446655440000', expected: [] },
  { text: 'timestamp 1767000000000 took 1767000000 ms', expected: [] },
  { text: 'order 4111 1111 1111 1112 shipped', expected: [] },
  { text: 'invoice 234567890123', expected: [] },
  { text: 'class="sk-loading-spinner-container-large"', expected: [] },
  { text: 'Meeting on 2026-12-28 at 15:30, room 4021', expected: [] },
  { text: 'max_tokens: 4096, temperature: 0.7', expected: [] },
  { text: 'https://localhost:3000/@scope/page', expected: [] },
  { text: 'SELECT * FROM users WHERE id = 9876543210', expected: [] },
  // Safe, but looks sensitive: 12 digits that happen to pass the Aadhaar checksum
  { text: 'tracking 234567890124', expected: [] },
  // Safe, but nothing nearby says that this is an ID
  { text: 'shipment 9876543210 is late', expected: [] },
];
