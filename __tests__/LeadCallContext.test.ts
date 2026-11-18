import AsyncStorage from '@react-native-async-storage/async-storage';
import {rememberLeadCall, resolveLeadCall} from '../src/utils/LeadCallContext';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    multiSet: jest.fn(async (items: [string, string][]) => {
      items.forEach(([key, value]) => store.set(key, value));
    }),
  };
});

test('stores a matching outgoing call once against its employee, lead and SIM session', async () => {
  const {dialedAt} = await rememberLeadCall('884', 12, '+919876543210');
  const call = {
    callSessionId: 'sim-18-1234',
    callType: 'OUTGOING',
    phoneNumber: '+91 98765 43210',
    duration: 21,
    timestamp: dialedAt + 1000,
  };
  await expect(resolveLeadCall(call, '885')).resolves.toBeNull();
  await expect(resolveLeadCall({...call, callType: 'INCOMING'}, '884')).resolves.toBeNull();
  await expect(resolveLeadCall({...call, phoneNumber: '9876543211'}, '884')).resolves.toBeNull();
  await expect(resolveLeadCall({...call, timestamp: dialedAt - 1}, '884')).resolves.toBeNull();
  await expect(resolveLeadCall({...call, timestamp: dialedAt + 600001}, '884')).resolves.toBeNull();
  await expect(resolveLeadCall(call, '884')).resolves.toBe(12);
  await expect(resolveLeadCall(call, '884')).resolves.toBe(12);
  await expect(resolveLeadCall({...call, callSessionId: 'sim-19-1235'}, '884')).resolves.toBeNull();
  expect(AsyncStorage.multiSet).toHaveBeenCalledTimes(1);
  expect(JSON.parse((await AsyncStorage.getItem('SIM_LEAD_CALL:884:sim-18-1234'))!))
    .toEqual({...call, leadId: 12});
});
