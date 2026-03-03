import jwt from 'jsonwebtoken'
import { ACCESS_EXPIRES_IN, REFRESH_EXPIRES_IN, System_REFRESH_TOKEN_SECRET_KEY, System_TOKEN_SECRET_KEY, User_REFRESH_TOKEN_SECRET_KEY, User_TOKEN_SECRET_KEY } from '../../../../config/config.service.js'
import { AudienceEnum, TokenTypeEnum } from '../../enums/security.enum.js'
import { RoleEnum } from '../../enums/user.enum.js'
import { BadRequestException, NotFoundException, UnauthorizedException } from '../response/error.response.js'
import { findOne } from '../../../DB/database.service.js'
import { tokenModel, UserModel } from '../../../DB/index.js'
import { randomUUID } from 'crypto'

export const generateToken = async ({
    payload = {},
    secret = User_TOKEN_SECRET_KEY,
    option = {}
} = {}) => {
    return jwt.sign(payload, secret, option)
}
export const verifyToken = async ({
    token,
    secret = User_TOKEN_SECRET_KEY,
} = {}) => {
    return jwt.verify(token, secret)
}

export const getTokenSignature = async (role) => {
    let accessSignature = undefined;
    let refreshSignature = undefined;
    let audience = AudienceEnum.User
    switch (role) {
        case RoleEnum.Admin:
            accessSignature = System_TOKEN_SECRET_KEY
            refreshSignature = System_REFRESH_TOKEN_SECRET_KEY
            audience = AudienceEnum.System
            break;

        default:
            accessSignature = User_TOKEN_SECRET_KEY
            refreshSignature = User_REFRESH_TOKEN_SECRET_KEY
            audience = AudienceEnum.User
            break;
    }
    return { accessSignature, refreshSignature, audience }
}

export const getSignatureLevel = async (audienceType) => {
    let signatureLevel
    switch (audienceType) {
        case AudienceEnum.System:
            signatureLevel = RoleEnum.Admin
            break;

        default:
            signatureLevel = RoleEnum.User
            break;
    }
    return signatureLevel
}

export const createLoginCredentials = async (user, issuer) => {

    const { accessSignature, refreshSignature, audience } = await getTokenSignature(user.role)
    const jwtid = randomUUID()
    const access_token = await generateToken({
        payload: { sub: user._id },
        secret: accessSignature,
        option: {
            issuer,
            audience: [TokenTypeEnum.Access, audience],
            expiresIn: ACCESS_EXPIRES_IN,
            jwtid,
        }
    })
    const refresh_token = await generateToken({
        payload: { sub: user._id },
        secret: refreshSignature,
        option: {
            issuer,
            audience: [TokenTypeEnum.Refresh, audience],
            expiresIn: REFRESH_EXPIRES_IN,
            jwtid,
        }
    })
    return { access_token, refresh_token }
}


export const decodeToken = async ({ token, tokenType = TokenTypeEnum.Access } = {}) => {
    const decode = jwt.decode(token);
    if (!decode?.aud?.length) {
        throw BadRequestException({ message: 'Fail to decoded this token aud is required' })
    }

    const [decodeTokenType, audienceType] = decode.aud
    if (decodeTokenType !== tokenType) {
        throw BadRequestException({
            message: `Invalid token type token of type ${decodeTokenType} 
            cannot access this api while we expected token of type ${tokenType}`
        })
    }
    if (decode.jti && await findOne({ model: tokenModel, filter: { jti: decode.jti } })) {
        throw UnauthorizedException({ message: "Invalid login session" })

    }
    const signatureLevel = await getSignatureLevel(audienceType)

    const { accessSignature, refreshSignature } = await getTokenSignature(signatureLevel)
    const verifiedData = await verifyToken({
        token,
        secret: tokenType == TokenTypeEnum.Refresh ? refreshSignature : accessSignature
    })
    const user = await findOne({ model: UserModel, filter: { _id: verifiedData.sub } })

    if (!user) {
        throw NotFoundException({ message: 'Not Register account' })
    }
    if (user.changeCredentialsTime && user.changeCredentialsTime.getTime() >= decode.iat * 1000) {
        throw UnauthorizedException({ message: "Invalid login session" })
    }
    return { user, decode }

}