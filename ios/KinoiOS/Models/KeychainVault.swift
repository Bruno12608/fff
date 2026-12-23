import Foundation
import Security

struct SavedBroadcasterCredential: Codable, Equatable {
    let email: String
    let password: String
}

/// Stores broadcaster credentials exclusively in the device's encrypted iOS Keychain
/// (never in UserDefaults, plaintext files, or remote servers).
enum KeychainVault {
    private static let service = "com.kino.ios.broadcaster-vault"
    static let supportedNetworks = ["vtm", "vrt", "play"]

    static func isSupportedNetwork(_ network: String) -> Bool {
        supportedNetworks.contains(network.lowercased())
    }

    static func maskEmail(_ email: String) -> String? {
        let clean = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return nil }
        guard let atIndex = clean.firstIndex(of: "@") else { return "***" }
        let localCount = clean.distance(from: clean.startIndex, to: atIndex)
        guard localCount > 1 else { return "***" }
        let firstChar = clean[clean.startIndex]
        return "\(firstChar)***\(clean[atIndex...])"
    }

    static func save(network: String, email: String, password: String) -> Bool {
        let key = network.lowercased()
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isSupportedNetwork(key), !cleanEmail.isEmpty, !password.isEmpty else {
            return false
        }
        guard let data = try? JSONEncoder().encode(
            SavedBroadcasterCredential(email: cleanEmail, password: password)
        ) else {
            return false
        }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]

        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
        ]

        let updateStatus = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecSuccess {
            return true
        }
        if updateStatus == errSecItemNotFound {
            var addQuery = query
            addQuery.merge(attributes) { _, new in new }
            return SecItemAdd(addQuery as CFDictionary, nil) == errSecSuccess
        }
        return false
    }

    static func load(network: String) -> SavedBroadcasterCredential? {
        let key = network.lowercased()
        guard isSupportedNetwork(key) else { return nil }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(SavedBroadcasterCredential.self, from: data)
    }

    @discardableResult
    static func delete(network: String) -> Bool {
        let key = network.lowercased()
        guard isSupportedNetwork(key) else { return false }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]

        let status = SecItemDelete(query as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }
}
