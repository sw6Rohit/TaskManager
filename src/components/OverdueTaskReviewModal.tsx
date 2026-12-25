import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, KeyboardAvoidingView, Modal, Platform, SafeAreaView, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import Icon from 'react-native-vector-icons/MaterialIcons';
import moment from 'moment';
import {agreeOverdueTask, acceptDeadlineApproval, submitTaskDeadlineExtension, getOverdueTaskReview} from './ExtendTaskDateModal';

export type ReviewTask = {taskId?: number | string; taskTitle?: string; categoryName?: string;
  responsiblePerson?: string; finishDatetime?: string | null; losePoint?: number | string | null; penaltyPoints?: number | null; canAgree?: boolean | number | string; canRequestExtension?: boolean | number | string; decisionStatus?: string};
export type ReviewTerms = {state: 'pending' | 'approved' | 'rejected' | 'accepted';
  extensionId?: number | string; approvedDeadline?: string; requestedDeadline?: string;
  penaltyPoints?: number; penaltyMode?: 'with_penalty' | 'without_penalty';
  remarks?: string; reason?: string};
export type ReviewChange = {taskId: number; newFinishDatetime: string; reason: string};
export type ReviewResult = {isSuccess: boolean; message?: string};
export type OverdueReviewActions = {
  extendOneDay?: (change: ReviewChange & {acceptPenalty: true; expectedPenaltyPoints: number}) => Promise<ReviewResult>;
  acceptApproval?: (terms: {taskId: number; extensionId: number | string;
    approvedDeadline: string; penaltyMode: 'with_penalty' | 'without_penalty';
    penaltyPoints: number; agreed: true}) => Promise<ReviewResult>;
};
type Props = {
  visible: boolean; tasks: ReviewTask[]; reviews: Record<string, ReviewTerms>;
  refreshing?: boolean; onClose: () => void; onRefresh: () => Promise<void>;
  onRequestExtension?: (change: ReviewChange) => Promise<ReviewResult>;
  onExtendOneDay?: OverdueReviewActions['extendOneDay'];
  onAcceptApproval?: OverdueReviewActions['acceptApproval'];
  onActionSaved?: (task: ReviewTask, review: ReviewTerms) => void;
};
const BLUE = '#2858DF';
const asBool = (value: unknown): boolean | undefined => {
  if (value === true || value === 1 || String(value).toLowerCase() === 'true' || value === '1') return true;
  if (value === false || value === 0 || String(value).toLowerCase() === 'false' || value === '0') return false;
  return undefined;
};
const actionBlocked = (task: ReviewTask) => ['PendingApproval', 'PendingAcceptance', 'InvalidDeadline'].includes(task.decisionStatus || '');

const nowIST = () => moment().utcOffset(330);
const parseDate = (value?: string | null) => moment((value ?? '').trim(),
  [moment.ISO_8601, 'MMM D YYYY h:mmA', 'MMM D YYYY h:mm A', 'YYYY-MM-DD HH:mm:ss'], 'en', true);
const displayDate = (value?: string | null) => {
  const date = parseDate(value);
  return date.isValid() ? date.format('DD MMM YYYY · hh:mm A') : value || 'Not available';
};
export const penaltyValue = (value: unknown): number | null => {
  if (value == null || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.abs(n) : null;
};
// Existing HRMS overdue response uses losePoint (negative); Type 7 uses penaltyPoints.
export const taskPenalty = (task?: ReviewTask | null): number | null =>
  penaltyValue(task?.penaltyPoints) ?? penaltyValue(task?.losePoint);

export const hasApprovedTerms = (review?: ReviewTerms) => !!review &&
  review.state === 'approved' && review.extensionId != null &&
  !!review.approvedDeadline && parseDate(review.approvedDeadline).isValid() &&
  (review.penaltyMode === 'with_penalty' || review.penaltyMode === 'without_penalty') &&
  review.penaltyPoints != null && Number.isFinite(review.penaltyPoints) && review.penaltyPoints >= 0 &&
  (review.penaltyMode !== 'without_penalty' || review.penaltyPoints === 0);

const OverdueTaskReviewModal: React.FC<Props> = ({visible, tasks, reviews, refreshing = false,
  onClose, onRefresh, onRequestExtension = submitTaskDeadlineExtension, onExtendOneDay = change => agreeOverdueTask(change.taskId, change.expectedPenaltyPoints), onAcceptApproval = terms => acceptDeadlineApproval(terms.taskId, terms.extensionId, terms.penaltyPoints)}) => {
  const [selected, setSelected] = useState<ReviewTask | null>(null);
  const [mode, setMode] = useState<'one_day' | 'request' | 'approval'>('one_day');
  const [days, setDays] = useState('1');
  const [time, setTime] = useState('23:59');
  const [reason, setReason] = useState('');
  const [agree, setAgree] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const session = useRef(0);
  useEffect(() => {mounted.current = true; return () => {mounted.current = false; session.current++;};}, []);
  useEffect(() => {if (!visible) {session.current++; setSelected(null); setPicker(false);}}, [visible]);
  const close = () => {if (!busyRef.current) {setSelected(null); setPicker(false); onClose();}};
  const open = (task: ReviewTask, next: typeof mode) => {
    session.current++; setSelected(task); setMode(next); setDays('1'); setTime('23:59');
    setReason(''); setAgree(false); setPicker(false); setError('');
    if (next === 'one_day' && penaltyValue(task.penaltyPoints) === null) {
      const currentSession = session.current;
      void loadOverdueReview().then(result => {
        if (!mounted.current || session.current !== currentSession) return;
        const fresh = result.tasks.find(t => String(t.taskId) === String(task.taskId));
        if (!fresh || asBool(fresh.canAgree) === false || actionBlocked(fresh)) {
          setError('This task is no longer eligible for direct agreement. Refresh decisions.');
          return;
        }
        const oldLoss = taskPenalty(task), newLoss = taskPenalty(fresh);
        if (oldLoss !== null && newLoss !== oldLoss) {
          setSelected({...task, canAgree: false});
          setError(`Penalty mismatch: attendance API shows ${oldLoss} points; extension API shows ${newLoss ?? 'unknown'}. Contact administrator before accepting.`);
          return;
        }
        setSelected({...task, ...fresh});
      }).catch(e => {if (mounted.current && session.current === currentSession) setError(e?.message || 'Unable to load penalty.');});
    }
  };
  const tomorrow = nowIST().add(1, 'day').format('DD MMM YYYY');
  const newDeadline = (n: number) => nowIST().add(n, 'days').startOf('day')
    .hour(Number(time.slice(0, 2))).minute(Number(time.slice(3))).format('YYYY-MM-DDTHH:mm:ss');
  const invoke = async (work: () => Promise<ReviewResult>, _review: ReviewTerms) => {
    if (busyRef.current || !selected) return;
    const currentSession = session.current;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const result = await work();
      if (result?.isSuccess !== true) throw new Error(result?.message || 'Unable to save this response.');
      if (mounted.current && currentSession === session.current) {
        await onRefresh();
        setSelected(null); setPicker(false);
      }
    } catch (failure: any) {
      if (mounted.current && currentSession === session.current)
        setError(failure?.response?.data?.message || failure?.message || 'Please try again.');
    } finally {busyRef.current = false; if (mounted.current) setBusy(false);}
  };
  const submit = async () => {
    if (!selected || busyRef.current) return;
    const taskId = Number(selected.taskId), loss = taskPenalty(selected);
    if (!Number.isSafeInteger(taskId) || taskId <= 0) return setError('Invalid task ID.');
    if (mode === 'approval') {
      const review = reviews[String(taskId)];
      if (!hasApprovedTerms(review)) return setError('Refresh to retrieve the approved deadline and penalty terms.');
      if (!agree) return setError('Please agree to the approved deadline and penalty terms.');
      if (!onAcceptApproval) return setError('Staff agreement API is not connected yet.');
      return invoke(() => onAcceptApproval({taskId, extensionId: review.extensionId!,
        approvedDeadline: review.approvedDeadline!, penaltyMode: review.penaltyMode!,
        penaltyPoints: review.penaltyPoints!, agreed: true}), {...review, state: 'accepted'});
    }
    const count = mode === 'one_day' ? 1 : Number(days);
    if (!Number.isInteger(count) || count < 1 || count > 365)
      return setError('For an approval request, select between 1 and 365 days from today.');
    const deadline = mode === 'one_day' ? nowIST().add(1, 'day').startOf('day').hour(23).minute(59).format('YYYY-MM-DDTHH:mm:ss') : newDeadline(count), parsed = parseDate(deadline), old = parseDate(selected.finishDatetime);
    if (!parsed.isValid() || !parsed.isAfter(nowIST()) || (old.isValid() && !parsed.isAfter(old)))
      return setError('The requested deadline must be in the future and later than the current deadline.');
    if (mode === 'one_day') {
      if (loss === null) return setError('Server penalty is unavailable. Refresh decisions before accepting.');
      if (!agree) return setError('Please accept the displayed penalty and tomorrow’s commitment.');
      if (!onExtendOneDay) return setError('The one-day extension API is not connected yet.');
      return invoke(() => onExtendOneDay({taskId, newFinishDatetime: deadline,
        reason: 'Accepted current penalty and committed to completion tomorrow.', acceptPenalty: true, expectedPenaltyPoints: loss}),
        {state: 'accepted', approvedDeadline: deadline, penaltyMode: 'with_penalty', penaltyPoints: loss});
    }
    if (!reason.trim()) return setError('Please enter a reason for requesting more time.');
    return invoke(() => onRequestExtension({taskId, newFinishDatetime: deadline, reason: reason.trim()}),
      {state: 'pending', requestedDeadline: deadline, reason: reason.trim()});
  };
  const unresolved = tasks.length;
  const knownLoss = tasks.reduce((sum, t) => sum + (taskPenalty(t) ?? 0), 0);
  const missingLoss = tasks.some(t => taskPenalty(t) === null);
  const activeReview = selected ? reviews[String(selected.taskId)] : undefined;
  const displayedPenalty = mode === 'approval' ? activeReview?.penaltyPoints : taskPenalty(selected);
  const ready = mode === 'request' || (mode === 'one_day' ? !!onExtendOneDay && penaltyValue(selected?.penaltyPoints) != null && displayedPenalty != null && asBool(selected?.canAgree) !== false && (!selected || !actionBlocked(selected)) : !!onAcceptApproval && hasApprovedTerms(activeReview));

  return <Modal visible={visible} animationType="slide" onRequestClose={close}>
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <View style={styles.flex}><Text style={styles.heading}>{selected ? mode === 'one_day' ? 'Accept penalty & commit' : mode === 'request' ? 'Request more time' : 'Review approved terms' : 'Review overdue tasks'}</Text>
            <Text style={styles.subtitle}>{nowIST().format('dddd, DD MMM YYYY')}</Text></View>
          <TouchableOpacity style={styles.close} disabled={busy} onPress={selected ? () => {setSelected(null); setPicker(false);} : close} accessibilityRole="button" accessibilityLabel={selected ? 'Back to task review' : 'Close task review'}><Icon name={selected ? 'arrow-back' : 'close'} size={23} color="#64748B" /></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!selected ? <>
            <View style={styles.stats}><View style={styles.stat}><Text style={styles.caption}>Tasks to review</Text><Text style={styles.statValue}>{tasks.length}</Text></View><View style={[styles.stat, styles.penalty]}><Text style={styles.caption}>Current penalty</Text><Text style={[styles.statValue, styles.red]}>{knownLoss} <Text style={styles.caption}>points{missingLoss ? ' + unknown' : ''}</Text></Text></View></View>
            <View style={styles.warning}><Text style={styles.warningTitle}>{unresolved ? 'Attendance blocked' : 'Responses saved · Checking server status'}</Text><Text style={styles.warningText}>One day: accept penalty and commit to tomorrow. More days: approval required. Agree to the approved terms before marking attendance.</Text></View>
            {tasks.length === 0 && <Text style={styles.note}>No tasks need review. Close and tap attendance to recheck your status.</Text>}
            {tasks.map(task => {const review = reviews[String(task.taskId)], loss = taskPenalty(task); return <View key={String(task.taskId)} style={styles.card}>
              <View style={styles.row}><Text style={styles.caption}>#{task.taskId}</Text><Text style={styles.overdueBadge}>Overdue review</Text></View>
              <Text style={styles.title}>{task.taskTitle}</Text><Text style={styles.subtitle}>{task.categoryName}</Text>
              {!!task.responsiblePerson && <Text style={styles.note}>Assigned to {task.responsiblePerson}</Text>}
              <Text style={styles.note}>Current deadline: {displayDate(task.finishDatetime)}</Text>
              <View style={styles.penaltyRow}><Text style={styles.caption}>Current penalty</Text><Text style={styles.loss}>{loss ?? 'Unavailable'}{loss !== null ? ' points' : ''}</Text></View>
              {task.decisionStatus === 'InvalidDeadline' ? <Text style={styles.error}>Deadline missing. Ask your administrator to correct this task.</Text> : review?.state === 'pending' ? <View style={styles.pending}><Text style={styles.pendingTitle}>Awaiting approval · Attendance blocked</Text><Text style={styles.note}>Requested: {displayDate(review.requestedDeadline)}</Text><Text style={styles.note}>Current deadline remains until approved and accepted. Refresh for the decision.</Text></View>
                : review?.state === 'approved' ? <View style={styles.pending}><Text style={styles.pendingTitle}>Approved · Your agreement is required</Text><Text style={styles.note}>Deadline: {displayDate(review.approvedDeadline)}</Text><Text style={styles.note}>Penalty: {review.penaltyMode === 'without_penalty' && review.penaltyPoints === 0 ? 'No penalty' : review.penaltyPoints == null ? 'Awaiting server details' : `${review.penaltyPoints} points`}</Text><TouchableOpacity style={styles.primary} disabled={busy || refreshing} onPress={() => open(task, 'approval')}><Text style={styles.primaryText}>Review & agree</Text></TouchableOpacity></View>
                : review?.state === 'accepted' ? <View style={styles.accepted}><Text style={styles.acceptedTitle}>Agreement saved</Text><Text style={styles.note}>Complete by {displayDate(review.approvedDeadline)}.</Text><Text style={styles.note}>{review.penaltyMode === 'without_penalty' ? 'No penalty' : `${review.penaltyPoints ?? '—'} penalty points accepted`}. Attendance remains subject to server validation.</Text></View>
                : <>{review?.state === 'rejected' && <Text style={[styles.note, styles.red]}>Request rejected. {review.remarks}</Text>}<TouchableOpacity style={styles.primary} disabled={busy || refreshing || asBool(task.canAgree) === false || actionBlocked(task)} onPress={() => open(task, 'one_day')}><Text style={styles.primaryText}>Agree</Text></TouchableOpacity><TouchableOpacity style={styles.secondary} disabled={busy || refreshing || asBool(task.canRequestExtension) === false || actionBlocked(task)} onPress={() => open(task, 'request')}><Text style={styles.secondaryText}>Disagree</Text></TouchableOpacity></>}
            </View>;})}
            <TouchableOpacity style={styles.secondary} disabled={refreshing || busy} onPress={() => void onRefresh()}>{refreshing ? <ActivityIndicator color={BLUE} /> : <Text style={styles.secondaryText}>Refresh decisions</Text>}</TouchableOpacity>
          </> : <>
            <View style={styles.card}><Text style={styles.caption}>#{selected.taskId}</Text><Text style={styles.title}>{selected.taskTitle}</Text><Text style={styles.note}>Original deadline: {displayDate(selected.finishDatetime)}</Text></View>
            <View style={styles.penaltyRow}><Text style={styles.caption}>{mode === 'approval' ? 'Approved penalty' : 'Current penalty'}</Text><Text style={styles.loss}>{mode === 'approval' && activeReview?.penaltyMode === 'without_penalty' && displayedPenalty === 0 ? 'No penalty' : `${displayedPenalty ?? 'Unavailable'}${displayedPenalty != null ? ' points' : ''}`}</Text></View>
            {mode === 'approval' ? <View style={styles.commit}><Text style={styles.title}>Approved completion deadline</Text><Text style={styles.note}>{displayDate(activeReview?.approvedDeadline)}</Text><Text style={styles.note}>{activeReview?.remarks}</Text></View> : <>
              {mode === 'request' ? <><Text style={styles.label}>Extra days from today</Text><View style={styles.chips}>{[1,2,3,7].map(n => <TouchableOpacity key={n} style={[styles.chip, Number(days) === n && styles.chipActive]} disabled={busy} onPress={() => setDays(String(n))}><Text style={styles.secondaryText}>{n} days</Text></TouchableOpacity>)}</View><TextInput style={styles.input} value={days} onChangeText={setDays} editable={!busy} keyboardType="number-pad" placeholder="Custom days (1–365)" accessibilityLabel="Number of days from today" /></> : <View style={styles.commit}><Text style={styles.title}>I will finish by tomorrow</Text><Text style={styles.note}>{tomorrow} · {time} · No approval needed</Text></View>}
              {mode === 'request' && <><Text style={styles.label}>Completion time</Text><TouchableOpacity style={styles.input} disabled={busy} onPress={() => setPicker(true)}><Text style={styles.secondaryText}>{time}　◷</Text></TouchableOpacity>
              {picker && <View>{Platform.OS === 'ios' && <TouchableOpacity style={styles.secondary} onPress={() => setPicker(false)}><Text style={styles.secondaryText}>Done</Text></TouchableOpacity>}<DateTimePicker value={nowIST().hour(Number(time.slice(0,2))).minute(Number(time.slice(3))).toDate()} mode="time" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(event,date) => {if (Platform.OS !== 'ios') setPicker(false); if (event.type !== 'dismissed' && date) setTime(moment(date).utcOffset(330).format('HH:mm'));}} /></View>}</>}
              {mode === 'request' && <><Text style={styles.note}>Requested: {Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 365 ? displayDate(newDeadline(Number(days))) : 'Select 1–365 days'}</Text><Text style={styles.label}>Reason for extension</Text><TextInput style={[styles.input, styles.reason]} multiline textAlignVertical="top" value={reason} onChangeText={setReason} editable={!busy} maxLength={500} placeholder="Why do you need more time?" /><Text style={styles.note}>One day may be automatically approved with penalty. Longer or repeat extensions require approval. Approver can waive penalty or reject. You must agree to the approved terms.</Text></>}
            </>}
            {mode !== 'request' && <TouchableOpacity style={styles.agreement} disabled={busy} accessibilityRole="checkbox" accessibilityState={{checked: agree}} onPress={() => setAgree(!agree)}><Icon name={agree ? 'check-box' : 'check-box-outline-blank'} size={23} color={BLUE} /><Text style={styles.agreementText}>{mode === 'one_day' ? `I accept ${displayedPenalty ?? 'the displayed'} penalty points and will complete this task tomorrow, ${tomorrow}, at ${time}.` : `I agree to complete this task by ${displayDate(activeReview?.approvedDeadline)} ${activeReview?.penaltyMode === 'without_penalty' ? 'without penalty' : `with ${displayedPenalty ?? 'the approved'} penalty points`}.`}</Text></TouchableOpacity>}
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {!ready && <Text style={styles.note}>This action needs a connected API that confirms the policy and saves your agreement. Attendance stays blocked until confirmed.</Text>}
            <TouchableOpacity style={[styles.primary, (!ready || busy) && styles.disabled]} disabled={!ready || busy} onPress={() => void submit()}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{mode === 'one_day' ? 'Accept penalty & confirm 1 day' : mode === 'request' ? 'Submit extension request' : 'I agree to the approved terms'}</Text>}</TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={busy} onPress={() => {setSelected(null);setPicker(false);}}><Text style={styles.secondaryText}>Back to tasks</Text></TouchableOpacity>
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
};
export default OverdueTaskReviewModal;
const styles = StyleSheet.create({
  flex:{flex:1},screen:{flex:1,backgroundColor:'#F5F7FB'},header:{padding:20,backgroundColor:'#FFFFFF',flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderBottomColor:'#E7EBF2'},heading:{fontSize:22,fontWeight:'700',color:'#18243B'},subtitle:{fontSize:11,color:'#788599',marginTop:5,lineHeight:17},close:{width:44,height:44,alignItems:'center',justifyContent:'center'},content:{padding:20,paddingBottom:36},stats:{flexDirection:'row',gap:10},stat:{flex:1,padding:15,backgroundColor:'#FFFFFF',borderRadius:12},penalty:{backgroundColor:'#FFF2F0'},caption:{fontSize:11,color:'#788599'},statValue:{fontSize:24,fontWeight:'700',color:'#18243B',marginTop:5},red:{color:'#B84242'},warning:{padding:14,backgroundColor:'#FFF6E8',borderRadius:11,marginVertical:18},warningTitle:{fontSize:13,color:'#866734',fontWeight:'700'},warningText:{fontSize:11,lineHeight:18,color:'#866734',marginTop:5},card:{padding:17,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E3E9F1',borderRadius:14,marginBottom:14},row:{flexDirection:'row',justifyContent:'space-between'},overdueBadge:{fontSize:10,color:'#B84242',backgroundColor:'#FFF0EE',paddingHorizontal:8,paddingVertical:4,borderRadius:6},title:{fontSize:15,fontWeight:'600',color:'#18243B',marginTop:10,lineHeight:22},note:{fontSize:11,lineHeight:18,color:'#788599',marginTop:9},penaltyRow:{padding:13,backgroundColor:'#FFF2F0',borderRadius:9,flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:14},loss:{fontSize:14,fontWeight:'700',color:'#B84242'},primary:{minHeight:47,backgroundColor:BLUE,alignItems:'center',justifyContent:'center',borderRadius:10,padding:12,marginTop:14},primaryText:{fontSize:12,fontWeight:'600',color:'#FFFFFF',textAlign:'center'},secondary:{minHeight:44,borderWidth:1,borderColor:'#D8E2FD',borderRadius:10,alignItems:'center',justifyContent:'center',padding:10,marginTop:9,backgroundColor:'#FFFFFF'},secondaryText:{fontSize:12,color:BLUE,fontWeight:'600'},pending:{backgroundColor:'#FFF8EB',padding:12,borderRadius:9,marginTop:14},pendingTitle:{fontSize:12,color:'#8B6B2F',fontWeight:'600'},accepted:{backgroundColor:'#EEF7F1',padding:12,borderRadius:9,marginTop:14},acceptedTitle:{fontSize:12,color:'#377451',fontWeight:'600'},commit:{padding:14,backgroundColor:'#EFF4FF',borderRadius:10,marginVertical:15},label:{fontSize:12,fontWeight:'600',color:'#526176',marginTop:20,marginBottom:9},input:{minHeight:49,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DFE6EF',borderRadius:10,padding:13,fontSize:14,color:'#18243B'},reason:{minHeight:100},chips:{flexDirection:'row',gap:8,marginBottom:12},chip:{flex:1,minHeight:44,borderRadius:10,borderWidth:1,borderColor:'#DFE6EF',alignItems:'center',justifyContent:'center'},chipActive:{backgroundColor:'#E9F0FF',borderColor:BLUE},agreement:{flexDirection:'row',gap:9,marginTop:20,alignItems:'flex-start',minHeight:44},agreementText:{flex:1,fontSize:12,lineHeight:20,color:'#526176'},error:{fontSize:12,color:'#B84242',lineHeight:19,marginTop:14},disabled:{opacity:0.5},
});

// Normalize the Type 7 response. Controller must return {isSuccess, data:{summary,tasks}}
// or {isSuccess, summary,tasks}; missing fields are treated as an error.
export async function loadOverdueReview() {
  const result = await getOverdueTaskReview();
  const payload = result.data ?? result;
  const rawSummary = payload.summary ?? payload.Summary ?? result.summary ?? result.Summary ?? (Array.isArray(payload) ? payload : undefined);
  const summary = Array.isArray(rawSummary) ? rawSummary[0] : rawSummary;
  const rows = payload.tasks ?? payload.Tasks ?? result.tasks ?? result.Tasks;
  if (!summary || !Array.isArray(rows)) throw new Error('Type 7 summary/tasks missing from API response.');
  const field = (r: any, key: string) => r[key] ?? r[key[0].toUpperCase() + key.slice(1)];
  if (asBool(field(summary,'isSuccess') ?? result.isSuccess) !== true || asBool(field(summary,'attendanceAllowed')) === undefined) throw new Error('Invalid Type 7 summary.');
  const tasks: ReviewTask[] = [];
  const reviews: Record<string, ReviewTerms> = {};
  for (const r of rows) {
    const taskId = field(r,'taskId');
    if (!Number.isSafeInteger(Number(taskId)) || Number(taskId) <= 0) throw new Error('Invalid Type 7 task ID.');
    if (asBool(field(r,'attendanceAllowed')) === true) continue;
    const status = field(r,'decisionStatus');
    const penalty = field(r,'penaltyPoints');
    const legacyLoss = field(r,'existingLosePoints') ?? field(r,'losePoint');
    const deadline = field(r,'requestedFinishDatetime');
    const mode = field(r,'isPenaltyApplicable');
    tasks.push({taskId, taskTitle: field(r,'taskTitle'), categoryName: field(r,'categoryName'), responsiblePerson: field(r,'responsiblePerson'), finishDatetime: field(r,'finishDatetime'),
      losePoint: legacyLoss, penaltyPoints: penaltyValue(penalty), decisionStatus: status,
      canAgree: asBool(field(r,'canAgree')), canRequestExtension: asBool(field(r,'canRequestExtension'))});
    if (status === 'PendingApproval' || status === 'PendingAcceptance' || status === 'Rejected') {
      reviews[String(taskId)] = {state: status === 'PendingApproval' ? 'pending' : status === 'PendingAcceptance' ? 'approved' : 'rejected',
        extensionId: field(r,'extensionId'), requestedDeadline: deadline, approvedDeadline: deadline,
        penaltyPoints: penalty == null ? undefined : Number(penalty),
        penaltyMode: asBool(mode) === true ? 'with_penalty' : asBool(mode) === false ? 'without_penalty' : undefined};
    }
  }
  return {tasks, reviews, attendanceAllowed: asBool(field(summary,'attendanceAllowed')) === true && tasks.length === 0};
}
