import AsyncStorage from '@react-native-async-storage/async-storage';
import {leadDialNumber} from './LeadPhone';

const MAX_DIAL_DELAY_MS = 10 * 60 * 1000;
const pendingKey = (employeeId: string) => `PENDING_SIM_LEAD_CALL:${employeeId}`;
const numberKey = (value: string) =>
  leadDialNumber('phone', value)?.replace(/^\+/, '');

type CallDetails = {
  callSessionId?: string;
  phoneNumber: string;
  callType: string;
  timestamp: number;
  duration: number;
};

type DialAttempt = {leadId: number; phoneNumber: string; dialedAt: number};

export async function rememberLeadCall(
  employeeId: string,
  leadId: number,
  phoneNumber: string,
) {
  const attempt: DialAttempt = {leadId, phoneNumber, dialedAt: Date.now()};
  await AsyncStorage.setItem(pendingKey(employeeId), JSON.stringify(attempt));
  return attempt;
}

export async function clearLeadCall(employeeId: string, attempt: DialAttempt) {
  const key = pendingKey(employeeId);
  if (await AsyncStorage.getItem(key) === JSON.stringify(attempt)) {
    await AsyncStorage.removeItem(key);
  }
}

export async function resolveLeadCall(
  call: CallDetails,
  employeeId: string,
): Promise<number | null> {
  const {callSessionId, phoneNumber, timestamp} = call;
  const number = numberKey(phoneNumber);
  if (
    !employeeId ||
    call.callType !== 'OUTGOING' ||
    !callSessionId ||
    !number ||
    !Number.isFinite(timestamp)
  ) {
    return null;
  }

  const sessionKey = `SIM_LEAD_CALL:${employeeId}:${callSessionId}`;
  const saved = await AsyncStorage.getItem(sessionKey);
  if (saved) return JSON.parse(saved).leadId;

  const pending = await AsyncStorage.getItem(pendingKey(employeeId));
  if (!pending) return null;
  const attempt: DialAttempt = JSON.parse(pending);
  if (
    numberKey(attempt.phoneNumber) !== number ||
    timestamp < attempt.dialedAt ||
    timestamp - attempt.dialedAt > MAX_DIAL_DELAY_MS
  ) {
    return null;
  }

  const claimKey = `SIM_LEAD_CALL_CLAIM:${employeeId}:${attempt.dialedAt}`;
  const claimed = await AsyncStorage.getItem(claimKey);
  if (claimed && claimed !== callSessionId) return null;
  await AsyncStorage.multiSet([
    [sessionKey, JSON.stringify({...call, leadId: attempt.leadId})],
    [claimKey, callSessionId],
  ]);
  return attempt.leadId;
}
