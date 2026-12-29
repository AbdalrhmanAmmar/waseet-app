import { useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import Text from '../CustomText';
import { Button, ui } from '../ui';
import { useSession } from '@/hooks/shared/use-session';
import { useCancelAlBashaOrderMutation } from '@/api/shared/orders';
import { actorFromUser } from '@/domain/internal-order-policy';
import { alBashaCancelDecision } from '@/domain/albasha-cancel-policy';
import { mutationError } from '@/domain/order-workflow';
import type { Order } from '@/types/models';
import { colors as p, styles as s } from './workspace-styles';

/** Cancel an Al Basha shipment from the order details, with an optional reason. */
export function AlBashaCancel({ order, disabled = false }: { order: Order; disabled?: boolean }) {
  const { userData } = useSession();
  const decision = alBashaCancelDecision(order, actorFromUser(userData));
  const [cancel, result] = useCancelAlBashaOrderMutation();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const lock = useRef(false);
  if (done) return <Text style={ui.caption}>تم إرسال إلغاء الطلب إلى الباشا.</Text>;
  if (!decision.allowed)
    return decision.reason ? <Text style={ui.caption}>{decision.reason}</Text> : null;
  const confirm = async () => {
    if (lock.current) return;
    lock.current = true;
    setError('');
    try {
      await cancel({ orderId: order.orderId, note }).unwrap();
      setOpen(false);
      setDone(true);
    } catch (e) {
      setError(mutationError(e));
    } finally {
      lock.current = false;
    }
  };
  if (!open)
    return (
      <Button
        title="إلغاء طلب الباشا"
        icon="close-circle-outline"
        secondary
        disabled={disabled}
        onPress={() => {
          setError('');
          setOpen(true);
        }}
      />
    );
  return (
    <View
      testID="albasha-cancel"
      style={[s.notice, { borderColor: '#EBC9C6', backgroundColor: '#FFF8F7', gap: 10 }]}
    >
      <Text style={s.name}>إلغاء الطلب لدى الباشا</Text>
      <Text style={s.hint}>
        سيُطلب من شركة الباشا إلغاء هذه الشحنة. إذا رفضت الشركة الإلغاء ستظهر لك رسالة بالسبب.
      </Text>
      <Text style={s.hint}>سبب الإلغاء (اختياري) · {note.length}/500</Text>
      <TextInput
        accessibilityLabel="سبب إلغاء طلب الباشا"
        placeholder="سبب الإلغاء (اختياري)"
        placeholderTextColor={p.muted}
        value={note}
        onChangeText={(text) => {
          setNote(text);
          setError('');
        }}
        multiline
        maxLength={500}
        editable={!result.isLoading}
        style={s.notes}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
      <Button
        title="تأكيد إلغاء الطلب"
        loading={result.isLoading}
        disabled={disabled}
        style={{ backgroundColor: p.danger }}
        onPress={() => void confirm()}
      />
      <Button
        title="رجوع"
        secondary
        disabled={result.isLoading}
        onPress={() => {
          setOpen(false);
          setError('');
        }}
      />
    </View>
  );
}
