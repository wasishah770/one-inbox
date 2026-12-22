import { RECORD_TYPE_LABELS, type RecordView } from '@one-inbox/shared';
import Link from 'next/link';
import { SHORT_NAMES } from '@/lib/departments';
import { formatTime, spokenAmount } from '@/lib/format';
import { PlotPlate } from './plot-plate';
import { RecordStatus } from './record-status';

/** The register of official records, with its amounts in one column to compare. */
export function RecordTable({
  records,
  showDepartments,
}: {
  records: readonly RecordView[];
  showDepartments: boolean;
}) {
  return (
    <table className="ledger">
      <thead>
        <tr>
          <th scope="col" className="w-[130px]">
            Number
          </th>
          <th scope="col" className="w-[150px]">
            Plot
          </th>
          <th scope="col">Record</th>
          <th scope="col" className="w-[150px] text-right">
            Amount, PKR
          </th>
          <th scope="col" className="w-[180px]">
            Approved
          </th>
          <th scope="col" className="w-[125px]">
            Status
          </th>
        </tr>
      </thead>
      <tbody>
        {records.map((record) => {
          const spoken = record.amountPkr === null ? null : spokenAmount(record.amountPkr);
          return (
            <tr key={record.id}>
              <td className="font-bold whitespace-nowrap tabular-nums">
                <Link href={`/records/${record.id}`} className="row-link text-link">
                  {record.reference}
                </Link>
              </td>
              <td>
                <PlotPlate code={record.plotCode} />
              </td>
              <td className={record.status === 'CANCELLED' ? 'text-pencil' : ''}>
                <span className="block font-bold">
                  {RECORD_TYPE_LABELS[record.recordType]}
                  {showDepartments && (
                    <span className="font-medium text-pencil">
                      , {SHORT_NAMES[record.department]}
                    </span>
                  )}
                </span>
                <span className="line-clamp-2 max-w-[64ch]">{record.summary}</span>
              </td>
              <td className="text-right whitespace-nowrap tabular-nums">
                {record.amountPkr !== null && (
                  <>
                    <span
                      className={`block text-lg font-bold ${record.status === 'CANCELLED' ? 'line-through' : ''}`}
                    >
                      {record.amountPkr.toLocaleString('en-US')}
                    </span>
                    {spoken !== null && <span className="text-sm text-pencil">{spoken}</span>}
                  </>
                )}
              </td>
              <td>
                <span className="block">{record.approvedBy}</span>
                <span className="block text-sm text-pencil">{formatTime(record.approvedAt)}</span>
              </td>
              <td>
                <RecordStatus status={record.status} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
