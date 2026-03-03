import { Router } from "express";
import { logout, profile, profileCoverImages, profileImage, rotate, shareProfile } from "./user.service.js";
import { successResponse, fileFieldValidation, localFileUpload } from "../../common/utils/index.js";
import { authentication, authorization, validation } from "../../middleware/index.js";
import { TokenTypeEnum } from "../../common/enums/security.enum.js";
import * as validators from './user.validation.js'
const router = Router()

router.post("/logout", authentication(), async (req, res, next) => {
    const status = await logout(req.body,req.user,req.decode)
    return successResponse({ res,status});
})
router.patch(
    '/profile-image',
    authentication(),
    localFileUpload({
        customPath: 'users/profile',
        validation: fileFieldValidation.image,
        maxSize: 5
    }).single('attachment'),
    validation(validators.profileImage),
    async (req, res, next) => {
        const account = await profileImage(req.file, req.user)
        return successResponse({ res, data: { account } });
    })

router.patch(
    '/profile-cover-image',
    authentication(),
    localFileUpload({
        customPath: 'users/profile/cover',
        validation: fileFieldValidation.image,
        maxSize: 5
    }).array('attachments', 5),
    validation(validators.profileCoverImages),
    async (req, res, next) => {
        const account = await profileCoverImages(req.files, req.user)
        return successResponse({ res, data: { account } })
    })

router.get(
    "/",
    authentication(),
    async (req, res, next) => {
        const account = await profile(req.user)
        return successResponse({ res, data: { account } });
    })
router.get(
    "/:userId/share-profile",
    validation(validators.shareProfile),
    async (req, res, next) => {
        const account = await shareProfile(req.params.userId)
        return successResponse({ res, data: { account } });
    })
router.post("/rotate", authentication(TokenTypeEnum.Refresh), async (req, res, next) => {
    const credentials = await rotate(req.user,req.decode, `${req.protocol}://${req.host}`)
    return successResponse({ res,status:201, data: {...credentials } });
})
export default router