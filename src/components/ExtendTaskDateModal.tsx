import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform,
  SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import Icon from 'react-native-vector-icons/MaterialIcons';
import moment from 'moment';
import {axiosRequest} from '../utils/ApiRequest';
import Constant from '../utils/Constant';

export type DeadlineTask = {
  taskId?: number | string;
  taskTitle?: string;
  finishDatetime?: string | Date | null;
};
export type DeadlineChange = {
  taskId: number;
  newFinishDatetime: string;
  reason: string;
};
export type DeadlineResult = {isSuccess: boolean; message?: string; data?: any; [key: string]: any};

// Shared API functions usable by DashboardSummary or any task screen.
export const TASK_DEADLINE_EXTENSION_API =
  'https://studentapinew.university99.com/api/tms/T02TaskDeadlineExtension';

const responseBody = (response: any) =>
  typeof response?.data?.isSuccess === 'boolean' ? response.data : response;

export const submitTaskDeadlineExtension = async (
  change: DeadlineChange,
): Promise<DeadlineResult> => {
  const response = await axiosRequest(
    TASK_DEADLINE_EXTENSION_API,
    Constant.API_REQUEST_METHOD.POST,
    {
      type: 1,
      taskId: change.taskId,
      newFinishDatetime: change.newFinishDatetime,
      extensionReason: change.reason.trim(),
    },
    60000,
  );
  const body = responseBody(response);
  if (body?.isSuccess !== true) {
    throw new Error(body?.message || response?.data?.message ||
      'Unable to submit extension request. Please try again.');
  }
  return {
    isSuccess: true,
    ...body,
    message: body.message || 'Extension request submitted successfully.',
  };
};

// Read the latest status from the Type 4 history API after a request.
export const getTaskDeadlineExtensionStatus = async (
  taskId: number,
): Promise<number | null> => {
  const response = await axiosRequest(
    TASK_DEADLINE_EXTENSION_API,
    Constant.API_REQUEST_METHOD.POST,
    {type: 4, taskId},
    60000,
  );
  const body = responseBody(response);
  if (body?.isSuccess !== true || !Array.isArray(body.data)) {
    throw new Error(body?.message || 'Unable to verify extension status.');
  }
  if (body.data.length === 0) return null;
  const latest = body.data[0];
  const value = latest.ApprovalStatus ?? latest.approvalStatus;
  if (value == null || ![0, 1, 2].includes(Number(value))) {
    throw new Error('Invalid extension status returned.');
  }
  return Number(value);
};
export type ExtendTaskDateModalProps = {
  visible: boolean;
  task: DeadlineTask | null;
  onClose: () => void;
  // Pass submitTaskDeadlineExtension or a custom API handler from the calling screen.
  onSubmit?: (change: DeadlineChange) => Promise<DeadlineResult>;
  onSuccess?: (change: DeadlineChange) => void;
};

const BLUE = '#2858DF';
const parseDate = (value?: string | Date | null) => value instanceof Date
  ? moment(value)
  : moment((value ?? '').trim(), [moment.ISO_8601, 'MMM D YYYY h:mmA',
      'MMM D YYYY h:mm A', 'MMM D YYYY hh:mmA', 'YYYY-MM-DD HH:mm:ss'], 'en', true);
const displayDate = (value?: string | Date | null) => {
  const date = parseDate(value);
  return date.isValid() ? date.format('DD MMM YYYY · hh:mm A') : String(value ?? '—');
};

const ExtendTaskDateModal: React.FC<ExtendTaskDateModalProps> = ({
  visible, task, onClose, onSubmit, onSuccess,
}) => {
  const [newDeadline, setNewDeadline] = useState(new Date());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const session = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {mounted.current = false; session.current += 1;};
  }, []);

  // Reset the form each time it is opened or the selected task changes.
  useEffect(() => {
    session.current += 1;
    busy.current = false;
    setSaving(false);
    setPicker(null);
    setError('');
    setReason('');
    if (!visible) return;
    const current = parseDate(task?.finishDatetime);
    const tomorrow = moment().add(1, 'day');
    const initial = current.isValid()
      ? moment.max(current.clone().add(1, 'day'), tomorrow)
      : tomorrow;
    setNewDeadline(initial.seconds(0).milliseconds(0).toDate());
  }, [visible, task?.taskId, task?.finishDatetime]);

  const close = () => {
    if (busy.current) return;
    Keyboard.dismiss();
    setPicker(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (busy.current) return;
    const taskId = Number(task?.taskId);
    if (!Number.isSafeInteger(taskId) || taskId <= 0) {
      setError('This task has no valid task ID.');
      return;
    }
    const selected = moment(newDeadline);
    const previous = parseDate(task?.finishDatetime);
    if (!selected.isValid() || !selected.isAfter(moment())) {
      setError('Select a future date and time.');
      return;
    }
    if (previous.isValid() && !selected.isAfter(previous)) {
      setError('The new deadline must be later than the current deadline.');
      return;
    }
    if (selected.clone().startOf('day').diff(moment.max(moment().startOf('day'), previous.isValid() ? previous.clone().startOf('day') : moment().startOf('day')), 'days') < 1) {
      setError('Select at least one calendar day of extension.'); return;
    }
    if (!reason.trim()) {
      setError('Please enter a reason for the extension.');
      return;
    }
    if (!onSubmit) {
      setError('The deadline extension API has not been connected yet.');
      return;
    }
    const change: DeadlineChange = {
      taskId,
      newFinishDatetime: selected.format('YYYY-MM-DDTHH:mm:ss'),
      reason: reason.trim(),
    };
    const submissionSession = session.current;
    busy.current = true;
    setSaving(true);
    setError('');
    Keyboard.dismiss();
    let confirmed = false;
    try {
      const result = await onSubmit(change);
      if (result?.isSuccess !== true) {
        throw new Error(result?.message || 'Unable to submit the extension request.');
      }
      confirmed = true;
    } catch (failure: any) {
      if (mounted.current && session.current === submissionSession) {
        setError(failure?.response?.data?.message || failure?.message || 'Unable to submit the extension request. Please try again.');
      }
    } finally {
      if (mounted.current && session.current === submissionSession) {
        busy.current = false;
        setSaving(false);
      }
    }
    if (confirmed && mounted.current && session.current === submissionSession) {
      onClose();
      onSuccess?.(change);
    }
  };

  return (
    <Modal visible={visible && task !== null} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.heading}>Extend task date</Text>
            <TouchableOpacity style={styles.close} disabled={saving} onPress={close}
              accessibilityRole="button" accessibilityLabel="Close extend date">
              <Icon name="close" size={24} color="#18243B" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <Text style={styles.taskId}>#{task?.taskId}</Text>
            <Text style={styles.taskTitle}>{task?.taskTitle || 'Task'}</Text>
            <View style={styles.currentDeadline}>
              <Text style={styles.label}>Current deadline</Text>
              <Text style={styles.value}>{displayDate(task?.finishDatetime)}</Text>
            </View>
            <Text style={styles.label}>Requested new date</Text>
            <TouchableOpacity style={styles.dateInput} disabled={saving}
              onPress={() => {Keyboard.dismiss(); setPicker('date');}}
              accessibilityRole="button" accessibilityLabel="Select new deadline date">
              <Text style={styles.value}>{moment(newDeadline).format('DD MMM YYYY')}</Text>
              <Icon name="event" size={21} color={BLUE} />
            </TouchableOpacity>
            <Text style={[styles.label, styles.spaced]}>Requested new time</Text>
            <TouchableOpacity style={styles.dateInput} disabled={saving}
              onPress={() => {Keyboard.dismiss(); setPicker('time');}}
              accessibilityRole="button" accessibilityLabel="Select new deadline time">
              <Text style={styles.value}>{moment(newDeadline).format('hh:mm A')}</Text>
              <Icon name="schedule" size={21} color={BLUE} />
            </TouchableOpacity>
            {picker && <View>
              {Platform.OS === 'ios' && <TouchableOpacity style={styles.pickerDone} onPress={() => setPicker(null)} accessibilityRole="button"><Text style={styles.link}>Done</Text></TouchableOpacity>}
              <DateTimePicker value={newDeadline} mode={picker}
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                minimumDate={picker === 'date' ? new Date() : undefined}
                onChange={(event, date) => {
                  const mode = picker;
                  if (Platform.OS !== 'ios') setPicker(null);
                  if (event.type === 'dismissed' || !date) return;
                  setNewDeadline(current => {
                    const next = new Date(current);
                    if (mode === 'date') next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
                    else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
                    return next;
                  });
                  setError('');
                }} />
            </View>}
            <Text style={[styles.label, styles.spaced]}>Reason for extension</Text>
            <TextInput style={styles.reason} value={reason}
              onChangeText={value => {setReason(value); setError('');}}
              multiline textAlignVertical="top" maxLength={500} editable={!saving}
              placeholder="Why do you need more time?" placeholderTextColor="#8A98AA"
              accessibilityLabel="Reason for deadline extension" />
            <Text style={styles.note}>One-day overdue extensions may be automatically approved with penalty. Other requests require approval. Your deadline changes only after you accept the approved terms.</Text>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {!onSubmit && <Text style={styles.note}>Date selection is ready. Saving will be available after the deadline extension API is connected.</Text>}
            <TouchableOpacity style={[styles.button, (saving || !onSubmit) && styles.disabled]}
              disabled={saving || !onSubmit} onPress={handleSubmit} accessibilityRole="button"
              accessibilityState={{disabled: saving || !onSubmit, busy: saving}}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Submit Extension Request</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancel} disabled={saving} onPress={close} accessibilityRole="button"><Text style={styles.link}>Cancel</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

export default ExtendTaskDateModal;

const styles = StyleSheet.create({
  flex: {flex: 1},
  screen: {flex: 1, backgroundColor: '#FFFFFF'},
  header: {paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#E8EDF5'},
  heading: {fontSize: 19, fontWeight: '700', color: '#18243B', flex: 1},
  close: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  content: {padding: 22, paddingBottom: 35},
  taskId: {fontSize: 10, color: '#8A98AA'},
  taskTitle: {fontSize: 15, fontWeight: '600', lineHeight: 22, color: '#18243B', marginTop: 8},
  label: {fontSize: 12, fontWeight: '600', color: '#64748B', marginBottom: 8},
  spaced: {marginTop: 19},
  currentDeadline: {padding: 16, borderRadius: 11, backgroundColor: '#F5F7FB', marginTop: 21, marginBottom: 24},
  value: {fontSize: 14, color: '#18243B'},
  dateInput: {minHeight: 52, borderWidth: 1, borderColor: '#E3E9F1', borderRadius: 11, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  reason: {minHeight: 110, borderWidth: 1, borderColor: '#E3E9F1', borderRadius: 11, padding: 14, fontSize: 14, color: '#18243B'},
  error: {fontSize: 12, color: '#A44E43', lineHeight: 19, marginTop: 12},
  note: {fontSize: 11, lineHeight: 18, color: '#8D99AA', marginTop: 19},
  button: {minHeight: 50, backgroundColor: BLUE, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 24},
  buttonText: {fontSize: 12, fontWeight: '700', color: '#FFFFFF'},
  disabled: {opacity: 0.5},
  cancel: {minHeight: 46, justifyContent: 'center', alignItems: 'center', marginTop: 8},
  link: {fontSize: 12, color: BLUE, fontWeight: '600'},
  pickerDone: {minHeight: 44, justifyContent: 'center', alignItems: 'flex-end'},
});

// All mutations use authenticated identity supplied by the API, never by the UI.
export const deadlineOperation = async (payload: Record<string, unknown>): Promise<DeadlineResult> => {
  const response = await axiosRequest(TASK_DEADLINE_EXTENSION_API,
    Constant.API_REQUEST_METHOD.POST, payload, 60000);
  const body = responseBody(response);
  if (body?.isSuccess !== true) throw new Error(body?.message || 'Unable to verify deadline operation.');
  return body;
};
export const agreeOverdueTask = (taskId: number, expectedPenaltyPoints: number) =>
  deadlineOperation({type: 5, taskId, isEmployeeAccepted: true, expectedPenaltyPoints});
export const acceptDeadlineApproval = (taskId: number, extensionId: number | string, expectedPenaltyPoints: number) =>
  deadlineOperation({type: 6, taskId, extensionId, isEmployeeAccepted: true, expectedPenaltyPoints});
export const getOverdueTaskReview = () => deadlineOperation({type: 7});
export const getPendingDeadlineApprovals = () => deadlineOperation({type: 8});
export const decideDeadlineApproval = (taskId: number, extensionId: number | string, approve: boolean, withPenalty: boolean, remarks: string) =>
  deadlineOperation({type: approve ? 2 : 3, taskId, extensionId, isPenaltyApplicable: approve ? withPenalty : null, approvalRemarks: remarks.trim()});
