import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { ActionButton } from '@apperp/ui/action-button';
import { Button } from '@apperp/ui/button';
import { DataTable } from '@apperp/ui/data-table';
import type { DataTableColumn } from '@apperp/ui/data-table';
import { InlineLookup } from '@apperp/ui/inline-lookup';
import type { LookupLoader } from '@apperp/ui/inline-lookup';
import { Input } from '@apperp/ui/input';
import {
    PageDialog,
    PageDialogContent,
    PageDialogToolbar,
    PageDialogBody,
} from '@apperp/ui/page-dialog';
import { api, errorMessage } from '../../api';
import PurchaseRequestPage from '../permintaan-pembelian-aset/PurchaseRequestPage';
import type {
    PurchaseRequest,
    RequestLine,
} from '../permintaan-pembelian-aset/PurchaseRequestPage';
import type { BarisPenerimaan } from './penerimaan';
import { availableRequestLines } from './receipt-request-lines';

export type PurchaseRequestCache = Map<string, Promise<PurchaseRequest>>;

type RequestOption = Pick<PurchaseRequest, 'id' | 'kode' | 'description'>;
const DIRECT_RECEIPT: RequestOption = {
    id: '',
    kode: 'Tanpa permintaan asal',
    description: null,
};
const lineColumns: DataTableColumn<RequestLine>[] = [
    {
        id: 'name',
        header: 'Barang',
        width: 240,
        cell: (line) => line.nama_aset,
    },
    {
        id: 'quantity',
        header: 'Diminta',
        width: 100,
        cell: (line) => line.quantity,
    },
    {
        id: 'received',
        header: 'Diterima',
        width: 100,
        cell: (line) => line.received_quantity ?? 0,
    },
    {
        id: 'remaining',
        header: 'Sisa',
        width: 100,
        cell: (line) => line.remaining_quantity ?? 0,
    },
];

function usePurchaseRequestItems(companyId?: string, canRead = true) {
    return useCallback<LookupLoader<RequestOption>>(
        async ({ query, cursor, signal }) => {
            if (!companyId || !canRead) {
                return { items: [DIRECT_RECEIPT], nextCursor: null };
            }

            const params = new URLSearchParams({
                exclude_cancelled: '1',
                legal_entity_id: companyId,
                q: query,
            });

            if (cursor) {
                params.set('cursor', cursor);
            }

            const result = await api<{
                data: PurchaseRequest[];
                next_cursor: string | null;
            }>(`/permintaan-pembelian-aset?${params}`, { signal });

            return {
                items: [
                    ...(!cursor && !query ? [DIRECT_RECEIPT] : []),
                    ...result.data,
                ],
                nextCursor: result.next_cursor,
            };
        },
        [companyId, canRead],
    );
}

function useCachedPurchaseRequest({
    companyId,
    requestId,
    canRead,
    requestCache,
    onLoaded,
}: {
    companyId?: string;
    requestId: string;
    canRead: boolean;
    requestCache?: MutableRefObject<PurchaseRequestCache>;
    onLoaded?: (request: PurchaseRequest) => void;
}) {
    const [selected, setSelected] = useState<PurchaseRequest | null>(null);
    const [requestOption, setRequestOption] = useState<RequestOption | null>(
        null,
    );
    const [loadError, setLoadError] = useState<{
        scope: string;
        message: string;
    } | null>(null);
    const [reload, setReload] = useState(0);
    const [loadedScope, setLoadedScope] = useState('');
    const onLoadedRef = useRef(onLoaded);

    useEffect(() => {
        onLoadedRef.current = onLoaded;
    }, [onLoaded]);

    const scope = `${companyId ?? ''}:${requestId}`;
    const error = loadError?.scope === scope ? loadError.message : '';
    const busy = Boolean(requestId && canRead && loadedScope !== scope);

    useEffect(() => {
        if (!requestId || !canRead) {
            return;
        }

        let cancelled = false;
        const cacheKey = `${companyId ?? ''}:${requestId}`;
        const cache = requestCache?.current;
        const controller = cache ? null : new AbortController();
        let pending = cache?.get(cacheKey);

        if (!pending) {
            pending = api<{ data: PurchaseRequest }>(
                `/permintaan-pembelian-aset/${requestId}`,
                controller ? { signal: controller.signal } : undefined,
            ).then(({ data }) => {
                if (data.legal_entity_id !== companyId) {
                    throw new Error('Permintaan berasal dari perusahaan lain.');
                }

                return data;
            });

            if (cache) {
                cache.set(cacheKey, pending);
                pending.catch(() => {
                    if (cache.get(cacheKey) === pending) {
                        cache.delete(cacheKey);
                    }
                });
            }
        }

        pending
            .then((data) => {
                if (cancelled) {
                    return;
                }

                setSelected(data);
                setRequestOption(data);
                onLoadedRef.current?.(data);
            })
            .catch((caught) => {
                if (!cancelled) {
                    setLoadError({
                        scope: cacheKey,
                        message: errorMessage(
                            caught,
                            'Baris permintaan belum dapat dimuat.',
                        ),
                    });
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadedScope(cacheKey);
                }
            });

        return () => {
            cancelled = true;
            controller?.abort();
        };
    }, [requestId, companyId, canRead, reload, requestCache]);

    const retry = () => {
        requestCache?.current.delete(scope);
        setLoadError(null);
        setLoadedScope('');
        setReload((value) => value + 1);
    };

    const request =
        selected?.id === requestId && selected.legal_entity_id === companyId
            ? selected
            : null;

    return {
        request,
        requestOption,
        setRequestOption,
        setSelected,
        setLoadError,
        setLoadedScope,
        busy,
        error,
        retry,
    };
}

function PurchaseRequestBatchModalContent({
    onOpenChange,
    companyId,
    orgUnitId,
    permissions,
    rows,
    initialRequest,
    requestCache,
    readOnly,
    onSelectLines,
}: {
    onOpenChange: (open: boolean) => void;
    companyId?: string;
    orgUnitId?: string | null;
    permissions: string[];
    rows: BarisPenerimaan[];
    initialRequest?: PurchaseRequest | null;
    requestCache?: MutableRefObject<PurchaseRequestCache>;
    readOnly: boolean;
    onSelectLines: (request: PurchaseRequest, ids: string[]) => void;
}) {
    const [pickedId, setPickedId] = useState(initialRequest?.id ?? '');
    const [selectedKeys, setSelectedKeys] = useState<string[]>(() =>
        initialRequest
            ? availableRequestLines(initialRequest, rows, -1)
                  .map((line) => line.id ?? '')
                  .filter(Boolean)
            : [],
    );
    const [filter, setFilter] = useState('');
    const [creating, setCreating] = useState(false);
    const batchRef = useRef<HTMLDivElement>(null);
    const canCreate =
        permissions.includes(
            'management-aset.permintaan-pembelian-aset.create',
        ) && Boolean(companyId && orgUnitId);
    const canRead = permissions.includes(
        'management-aset.permintaan-pembelian-aset.read',
    );
    const loadItems = usePurchaseRequestItems(companyId, canRead);
    const {
        request: loadedRequest,
        requestOption,
        setRequestOption,
        setSelected,
        setLoadError,
        setLoadedScope,
        busy,
        error,
        retry,
    } = useCachedPurchaseRequest({
        companyId,
        requestId: initialRequest ? '' : pickedId,
        canRead,
        requestCache,
        onLoaded: (loaded) => {
            setSelectedKeys(
                availableRequestLines(loaded, rows, -1)
                    .map((line) => line.id ?? '')
                    .filter(Boolean),
            );
        },
    });
    const activeRequest = initialRequest ?? loadedRequest;
    const available = useMemo(
        () =>
            activeRequest ? availableRequestLines(activeRequest, rows, -1) : [],
        [activeRequest, rows],
    );
    const filteredLines = useMemo(() => {
        const keyword = filter.trim().toLowerCase();

        if (!keyword) {
            return available;
        }

        return available.filter((line) =>
            `${line.nama_aset} ${line.specification}`
                .toLowerCase()
                .includes(keyword),
        );
    }, [available, filter]);

    return (
        <>
            <PageDialog open onOpenChange={onOpenChange}>
                <PageDialogContent
                    ref={batchRef}
                    title="Ambil barang dari permintaan"
                    recordTitle={activeRequest?.kode}
                >
                    <PageDialogToolbar>
                        <ActionButton
                            action="add"
                            type="button"
                            disabled={
                                readOnly ||
                                selectedKeys.length === 0 ||
                                !activeRequest
                            }
                            onClick={() => {
                                if (!activeRequest || readOnly) {
                                    return;
                                }

                                onSelectLines(activeRequest, selectedKeys);
                                onOpenChange(false);
                            }}
                        />
                        <ActionButton
                            action="cancel"
                            type="button"
                            onClick={() => onOpenChange(false)}
                        />
                    </PageDialogToolbar>
                    <PageDialogBody>
                        <div className="space-y-4">
                            {!initialRequest && (
                                <InlineLookup<RequestOption>
                                    label="No. permintaan pembelian"
                                    value={
                                        !pickedId
                                            ? null
                                            : requestOption?.id === pickedId
                                              ? requestOption
                                              : null
                                    }
                                    loadItems={loadItems}
                                    columns={[
                                        {
                                            id: 'code',
                                            header: 'Nomor',
                                            width: 112,
                                            cell: (row) => row.kode,
                                        },
                                        {
                                            id: 'description',
                                            header: 'Keterangan',
                                            width: 240,
                                            cell: (row) =>
                                                row.description ?? '—',
                                        },
                                    ]}
                                    getItemValue={(row) => row.id}
                                    getItemLabel={(row) => row.kode}
                                    getSearchText={(row) =>
                                        `${row.kode} ${row.description ?? ''}`
                                    }
                                    onValueChange={(option) => {
                                        if (
                                            !option.id ||
                                            option.id === pickedId
                                        ) {
                                            return;
                                        }

                                        setPickedId(option.id);
                                        setRequestOption(option);
                                        setSelected(null);
                                        setLoadedScope('');
                                        setLoadError(null);
                                        setSelectedKeys([]);
                                        setFilter('');
                                    }}
                                    disabled={readOnly || !companyId}
                                    portalContainer={batchRef}
                                    showDetails={false}
                                    onCreate={
                                        !readOnly && canCreate && canRead
                                            ? () => setCreating(true)
                                            : undefined
                                    }
                                    emptyMessage="Tidak ada permintaan yang tersedia."
                                />
                            )}
                            {busy && (
                                <p
                                    role="status"
                                    className="text-muted-foreground text-sm"
                                >
                                    Memuat barang yang diminta…
                                </p>
                            )}
                            {error && (
                                <p
                                    role="alert"
                                    className="text-destructive text-sm"
                                >
                                    {error}{' '}
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={retry}
                                    >
                                        Coba lagi
                                    </Button>
                                </p>
                            )}
                            {activeRequest && (
                                <>
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <p className="text-muted-foreground text-sm">
                                            Semua barang tersedia langsung
                                            tercentang ({selectedKeys.length}{' '}
                                            dari {available.length} dipilih).
                                            Hapus centang untuk barang yang
                                            tidak ikut diterima.
                                        </p>
                                        {available.length > 8 && (
                                            <div className="w-full sm:w-64">
                                                <Input
                                                    aria-label="Cari barang dalam permintaan"
                                                    placeholder="Cari nama barang…"
                                                    value={filter}
                                                    onChange={(event) =>
                                                        setFilter(
                                                            event.target.value,
                                                        )
                                                    }
                                                />
                                            </div>
                                        )}
                                    </div>
                                    <DataTable
                                        data={filteredLines}
                                        columns={lineColumns}
                                        getRowKey={(line) => line.id ?? ''}
                                        getRowLabel={(line) => line.nama_aset}
                                        scrollMode="inline"
                                        selection={{
                                            selectedKeys,
                                            onSelectedKeysChange: (keys) =>
                                                setSelectedKeys(
                                                    keys.map(String),
                                                ),
                                        }}
                                        emptyMessage="Tidak ada barang tersisa yang dapat diterima."
                                    />
                                </>
                            )}
                        </div>
                    </PageDialogBody>
                </PageDialogContent>
            </PageDialog>
            {creating && canCreate && (
                <PurchaseRequestPage
                    context={{
                        legal_entity_id: companyId ?? null,
                        org_unit_id: orgUnitId ?? null,
                    }}
                    permissions={permissions}
                    createCard={{
                        onClose: () => setCreating(false),
                        onCreated: (created) => {
                            setCreating(false);
                            setPickedId(created.id);
                            setRequestOption(created);
                            setSelected(null);
                            setLoadedScope('');
                            setLoadError(null);
                            setSelectedKeys([]);
                        },
                    }}
                />
            )}
        </>
    );
}

export function PurchaseRequestBatchDialog({
    open,
    ...props
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    companyId?: string;
    orgUnitId?: string | null;
    permissions: string[];
    rows: BarisPenerimaan[];
    initialRequest?: PurchaseRequest | null;
    requestCache?: MutableRefObject<PurchaseRequestCache>;
    readOnly: boolean;
    onSelectLines: (request: PurchaseRequest, ids: string[]) => void;
}) {
    if (!open) {
        return null;
    }

    return <PurchaseRequestBatchModalContent {...props} />;
}

export default function PurchaseRequestPicker({
    companyId,
    orgUnitId,
    permissions,
    initialRequestId,
    value,
    rows,
    rowIndex,
    readOnly,
    portalContainer,
    requestCache,
    onChange,
    onSelectLines,
}: {
    companyId?: string;
    orgUnitId?: string | null;
    permissions: string[];
    initialRequestId?: string | null;
    value: string;
    rows: BarisPenerimaan[];
    rowIndex: number;
    readOnly: boolean;
    portalContainer: RefObject<HTMLDivElement | null>;
    requestCache?: MutableRefObject<PurchaseRequestCache>;
    onChange: (
        line: RequestLine | null,
        request: PurchaseRequest | null,
    ) => void;
    onSelectLines: (request: PurchaseRequest, ids: string[]) => void;
}) {
    const [requestId, setRequestId] = useState(initialRequestId ?? '');
    const [batchOpen, setBatchOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const canCreate =
        permissions.includes(
            'management-aset.permintaan-pembelian-aset.create',
        ) && Boolean(companyId && orgUnitId);
    const canRead = permissions.includes(
        'management-aset.permintaan-pembelian-aset.read',
    );
    const loadItems = usePurchaseRequestItems(companyId, canRead);
    const {
        request,
        requestOption,
        setRequestOption,
        setSelected,
        setLoadError,
        setLoadedScope,
        busy,
        error,
        retry,
    } = useCachedPurchaseRequest({
        companyId,
        requestId,
        canRead,
        requestCache,
    });
    const available = request
        ? availableRequestLines(request, rows, rowIndex)
        : [];
    const batchLines = available.filter(
        (line) =>
            !rows.some((row) => row.permintaan_pembelian_detail_id === line.id),
    );
    const chooseRequest = (option: RequestOption) => {
        if (option.id === requestId) {
            return;
        }

        setRequestId(option.id);
        setRequestOption(option);
        setSelected(null);
        setLoadedScope('');
        setLoadError(null);
        onChange(null, null);
    };

    return (
        <div className="space-y-3">
            <InlineLookup<RequestOption>
                label="No. permintaan pembelian"
                value={
                    !requestId
                        ? DIRECT_RECEIPT
                        : requestOption?.id === requestId
                          ? requestOption
                          : null
                }
                displayValue={
                    requestId
                        ? (rows[rowIndex]?.purchase_request_code ?? '')
                        : ''
                }
                loadItems={loadItems}
                columns={[
                    {
                        id: 'code',
                        header: 'Nomor',
                        width: 112,
                        cell: (row) => (row.id ? row.kode : '—'),
                    },
                    {
                        id: 'description',
                        header: 'Keterangan',
                        width: 240,
                        cell: (row) =>
                            row.id ? (row.description ?? '—') : row.kode,
                    },
                ]}
                getItemValue={(row) => row.id}
                getItemLabel={(row) => row.kode}
                getSearchText={(row) => `${row.kode} ${row.description ?? ''}`}
                onValueChange={chooseRequest}
                disabled={readOnly || !companyId}
                portalContainer={portalContainer}
                showDetails={false}
                onCreate={
                    !readOnly && canCreate && canRead
                        ? () => setCreating(true)
                        : undefined
                }
                emptyMessage="Tidak ada permintaan yang tersedia."
            />
            {request && (
                <>
                    <InlineLookup<RequestLine>
                        label="Barang yang diminta"
                        value={
                            request.details?.find(
                                (line) => line.id === value,
                            ) ?? null
                        }
                        items={available}
                        columns={lineColumns}
                        getItemValue={(line) => line.id ?? ''}
                        getItemLabel={(line) => line.nama_aset}
                        getSearchText={(line) =>
                            `${line.nama_aset} ${line.specification}`
                        }
                        onValueChange={(line) => onChange(line, request)}
                        disabled={readOnly || busy}
                        portalContainer={portalContainer}
                        showDetails={false}
                        showFullList={false}
                        emptyMessage="Tidak ada barang tersisa yang dapat diterima."
                    />
                    {!readOnly && batchLines.length > 1 && (
                        <Button
                            type="button"
                            variant="ghost"
                            disabled={busy || batchLines.length === 0}
                            onClick={() => setBatchOpen(true)}
                        >
                            Pilih beberapa barang…
                        </Button>
                    )}
                </>
            )}
            {busy && (
                <p role="status" className="text-muted-foreground text-sm">
                    Memuat barang yang diminta…
                </p>
            )}
            {error && (
                <p role="alert" className="text-destructive text-sm">
                    {error}
                    <Button type="button" variant="ghost" onClick={retry}>
                        Coba lagi
                    </Button>
                </p>
            )}
            <PurchaseRequestBatchDialog
                open={batchOpen}
                onOpenChange={setBatchOpen}
                companyId={companyId}
                orgUnitId={orgUnitId}
                permissions={permissions}
                rows={rows}
                initialRequest={request}
                requestCache={requestCache}
                readOnly={readOnly}
                onSelectLines={onSelectLines}
            />
            {creating && canCreate && (
                <PurchaseRequestPage
                    context={{
                        legal_entity_id: companyId ?? null,
                        org_unit_id: orgUnitId ?? null,
                    }}
                    permissions={permissions}
                    createCard={{
                        onClose: () => setCreating(false),
                        onCreated: (created) => {
                            setCreating(false);
                            chooseRequest(created);
                        },
                    }}
                />
            )}
        </div>
    );
}
