import { CLIENT_IDS } from "../../../config/config.service.js";
import { ProviderEnum } from "../../common/enums/index.js";
import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException, compareHash, createLoginCredentials, encrypt, generateHash, generateOtp } from "../../common/utils/index.js";
import { UserModel, findOne, createOne, updateOne, deleteOne } from "../../DB/index.js";
import { sendOTP } from '../../middleware/index.js'

import { OAuth2Client } from 'google-auth-library';


export const signup = async (inputs) => {
    const { username, email, password, phone } = inputs;
    const checkUserExist = await findOne({
        model: UserModel,
        filter: { email },
        select: 'email',
        option: {}
    });
    if (checkUserExist) {
        return ConflictException({ message: 'Email Exist' })
    }
    const otp = generateOtp();
    const user = await createOne({
        model: UserModel,
        data: [{
            username,
            email,
            password: await generateHash({ plainText: password }),
            phone: await encrypt(phone),
            otp: await generateHash({ plainText: otp }),
            otpExpire: new Date(Date.now() + 5 * 60 * 1000),
            provider: ProviderEnum.System
        }]
    })
    await sendOTP(email, otp);
    return user
}

export const login = async (inputs, issuer) => {
    const { email, password } = inputs;
    const user = await findOne(
        {
            model: UserModel,
            filter: { email },
            select: '',
            option: {
                lean: true,
            }
        }
    );
    if (!user) {
        throw NotFoundException({ message: 'invalid login credentials or invalid login approach' })
    }
    let match = await compareHash({ plainText: password, cipherText: user.password })
    if (!match) {
        throw NotFoundException({ message: 'invalid login credentials' })
    }

    return await createLoginCredentials(user, issuer)
}

export const verifyOtp = async (inputs) => {
    const { email, otp } = inputs;
    const account = await findOne({ model: UserModel, filter: { email } });
    if (!account) {
        throw NotFoundException({ message: 'User Not Found' })
    }
        let match = await compareHash({ plainText: otp, cipherText: account.otp })
    
    if (!match) {
        throw UnauthorizedException({ message: "Invalid verified " })
    }
    if (Date.now() > new Date(account.otpExpire).getTime()) {
        await updateOne({
            model: UserModel,
            filter: { email },
            update: { $unset: {otp: "", otpExpire: "" }}
        });
        throw UnauthorizedException({ message: "OTP Expired" });
    }
    await updateOne(
        {
            model: UserModel,
            filter: { email },
            update: {
                $unset: {
                    "otp": "",
                    "otpExpire": ""
                }
            }
        });
    return account
} 

const verifyGoogleAccount = async (idToken) => {
    const client = new OAuth2Client();
    const ticket = await client.verifyIdToken({
        idToken,
        audience: CLIENT_IDS,
    });
    const payload = ticket.getPayload();
    if (!payload?.email_verified) {
        throw BadRequestException({ message: 'Fail to verify this account with google' })
    }
    return payload;
}

export const loginWithGmail = async ({ idToken }, issuer) => {

    const payload = await verifyGoogleAccount(idToken);
    const user = await findOne({ model: UserModel, filter: { email: payload.email, provider: ProviderEnum.Google } });
    if (!user) {
        throw NotFoundException({ message: 'invalid login credentials or invalid login approach' })

    }

    return await createLoginCredentials(user, issuer)
}

export const signupWithGmail = async ({ idToken }, issuer) => {

    const payload = await verifyGoogleAccount(idToken);
    const checkUserExist = await findOne({ model: UserModel, filter: { email: payload.email } });
    if (checkUserExist) {
        if (checkUserExist?.provider == ProviderEnum.System) {
            throw ConflictException({ message: 'account already exist with different provider' })
        }
        const account = await loginWithGmail({ idToken }, issuer)
        return { account, status: 200 }
    }
    const user = await createOne(
        {
            model: UserModel,
            data: [{
                firstName: payload.given_name,
                lastName: payload.family_name,
                email: payload.email,
                provider: ProviderEnum.Google,
                profilePic: payload.picture,
                confirmEmail: new Date()
            }]
        })
    return { account: await createLoginCredentials(user, issuer) }
}