import { BadRequestException } from "../common/utils/response/index.js"


export const validation = (Schema) => {
    return (req, res, next) => {
        const errors = []
        for (const key of Object.keys(Schema)) {
            const validationResult = Schema[key].validate(req[key], { abortEarly: false })
            if (validationResult.error) {
                errors.push({ key, details: validationResult.error.details.map(ele=>{
                    return {path:ele.path , message:ele.message}
                }) })
            }

        }
        if (errors.length) {
            throw BadRequestException({ message: 'validation Error', extra:errors })

        }
        next()
    }
}