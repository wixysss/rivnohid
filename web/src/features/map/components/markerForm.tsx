import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useMarkerTypes} from "../hooks/useMarkerTypes.ts";
import {useCreateMarker} from "../hooks/useCreateMarker.ts";
import {markerSchema, type MarkerValues} from "../schemas.ts";
import type {Point} from "../types.ts";
import {LEVEL_META, SEVERITY_LEVEL, SEVERITY_ORDER} from "../../../shared/ui/levels.ts";
import {LevelIcon} from "../../../shared/ui/levelIcon.tsx";
import {btn} from "../../../shared/ui/card.tsx";

// Позначки, які ставить лише пристрій, — у формі їх не пропонуємо
const DEVICE_ONLY = ['device', 'road', 'point']

type MarkerFormProps = {
    point: Point
    onSuccess: () => void
    onCancel?: () => void
}
export const MarkerForm = ({point, onSuccess, onCancel}: MarkerFormProps) => {
    const {register, handleSubmit, setError, setValue, watch, formState: {errors, isSubmitting}} =
        useForm<MarkerValues>({resolver: zodResolver(markerSchema), defaultValues: {severity: 'warning', description: ''}})
    const {data: types} = useMarkerTypes()
    const {mutateAsync} = useCreateMarker()
    const severity = watch('severity')
    const typeId = watch('typeId')

    const onSubmit = async (values: MarkerValues) => {
        try {
            await mutateAsync({...values, ...point})
            onSuccess()
        } catch (e) {
            console.error('createMarker failed', e)
            const detail = e instanceof Error ? e.message : (e as { message?: string })?.message
            setError('root', {message: `Не вдалося зберегти${detail ? `: ${detail}` : ''}. Спробуйте ще раз.`})
        }
    }
    return (
        <form onSubmit={handleSubmit(onSubmit)} className='flex flex-col gap-4'>
            <p className='text-xs text-muted'>Місце: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}</p>

            <div>
                <h3 className='rv-label mb-2'>Тип проблеми</h3>
                <div className='grid grid-cols-2 gap-2'>
                    {types?.filter((t) => !DEVICE_ONLY.includes(t.slug)).map((t) => (
                        <label key={t.id} className='relative cursor-pointer'>
                            {/* register + valueAsNumber для radio не працює (RHF віддає рядок), тому число кладемо самі */}
                            <input type='radio' name='typeId' value={t.id} className='peer sr-only' checked={typeId === t.id}
                                   onChange={() => setValue('typeId', t.id, {shouldValidate: true, shouldDirty: true})}/>
                            <span className='block rounded-xl border border-line px-3 py-2.5 text-center text-sm font-medium peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:font-semibold peer-checked:text-brand'>
                                {t.label}
                            </span>
                        </label>
                    ))}
                </div>
                {types && types.length === 0 && <p className='text-sm text-sos'>Типи позначок не завантажились. Оновіть сторінку.</p>}
                {errors.typeId && <p className='mt-1.5 text-sm text-sos'>{errors.typeId.message}</p>}
            </div>

            <div>
                <h3 className='rv-label mb-2'>Стан</h3>
                <div className='grid grid-cols-3 gap-2'>
                    {SEVERITY_ORDER.map((s) => {
                        const m = LEVEL_META[SEVERITY_LEVEL[s]]
                        const on = severity === s
                        return (
                            <label key={s} className='flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-center'
                                   style={on ? {background: m.soft, borderColor: m.color} : {borderColor: '#e2e3dd'}}>
                                <input type='radio' value={s} className='sr-only' {...register('severity')}/>
                                <LevelIcon level={SEVERITY_LEVEL[s]} size={16}/>
                                <span className='text-sm font-semibold leading-tight' style={{color: m.text}}>{m.label}</span>
                            </label>
                        )
                    })}
                </div>
                {errors.severity && <p className='mt-1.5 text-sm text-sos'>{errors.severity.message}</p>}
            </div>

            <div>
                <h3 className='rv-label mb-2'>Опис</h3>
                <textarea rows={2} placeholder='Що саме тут заважає?' {...register('description')}
                          className='w-full resize-y rounded-xl border border-line p-3 text-[15px] outline-none focus:border-brand'/>
                {errors.description && <p className='mt-1 text-sm text-sos'>{errors.description.message}</p>}
            </div>

            {errors.root && <p role='alert' className='break-words text-sm text-sos'>{errors.root.message}</p>}

            {/* На телефоні кнопки липнуть до низу панелі, щоб не треба було скролити форму */}
            <div className='sticky bottom-[-18px] -mx-[18px] -mb-[18px] flex gap-2 bg-white px-[18px] pb-[18px] pt-2 shadow-[0_-8px_8px_-8px_rgba(0,0,0,0.12)] md:static md:m-0 md:p-0 md:shadow-none'>
                <button className={`${btn.primary} flex-1 py-3`} type='submit' disabled={isSubmitting}>Додати точку</button>
                {onCancel && <button type='button' className={btn.outline} onClick={onCancel}>Скасувати</button>}
            </div>
        </form>
    )
}