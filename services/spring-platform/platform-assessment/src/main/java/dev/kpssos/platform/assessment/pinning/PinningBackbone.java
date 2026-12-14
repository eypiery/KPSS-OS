package dev.kpssos.platform.assessment.pinning;

import java.util.List;

/**
 * The read side of the platform event backbone the pinning consumer needs (implemented by {@link PinningBackboneReader}
 * over the dedicated read-only backbone pool).
 */
public interface PinningBackbone {

  /**
   * The next bounded page of SETTLED {@value PublishedQuestionEvent#EVENT_TYPE} rows of backbone transactions strictly
   * after {@code afterAppendXid}, in {@code (append_xid, event_id)} order. A page holds whole backbone transactions only.
   *
   * @throws PinningBackboneTransactionTooLargeException one transaction holds more rows than one page (fail closed)
   */
  List<PinningBackboneMessage> poll(long afterAppendXid, int limit);
}
