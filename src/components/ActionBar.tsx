import React, {useState} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
} from 'react-native';

import Icon from 'react-native-vector-icons/MaterialIcons';
import {
  useNavigation,
  DrawerActions,
} from '@react-navigation/native';

interface HeaderProps {
  title: string;
  subtitle?: string;

  showBackButton?: boolean;
  onBackPress?: () => void;
  onMenuIconPress?: () => void;

  rightIcon?: string;
  onRightIconPress?: () => void;

  showSearch?: boolean;
  searchPlaceholder?: string;
  onChangeText?: (text: string) => void;
  onCloseSearch?: () => void;
}

const ActionBar: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showBackButton = false,
  onBackPress,
  onMenuIconPress,
  rightIcon,
  onRightIconPress,
  showSearch = false,
  searchPlaceholder = 'Search...',
  onChangeText,
  onCloseSearch,
}) => {
  const navigation = useNavigation();

  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const handleBack = () => {
    if (onBackPress) {
      onBackPress();
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  const handleMenu = () => {
    if (onMenuIconPress) {
      onMenuIconPress();
    } else {
      navigation.dispatch(DrawerActions.openDrawer());
    }
  };

  const handleSearch = (value: string) => {
    setSearchQuery(value);
    onChangeText?.(value);
  };

  const closeSearch = () => {
    setIsSearching(false);
    setSearchQuery('');
    onChangeText?.('');
    onCloseSearch?.();
  };

  return (
    <View style={styles.container}>
      {isSearching ? (
        <View style={styles.searchContainer}>
          <Icon name="search" size={23} color="#526E8C" />

          <TextInput
            autoFocus
            value={searchQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor="#8091A4"
            style={styles.searchInput}
            onChangeText={handleSearch}
          />

          <TouchableOpacity
            accessibilityLabel="Close search"
            style={styles.iconButton}
            onPress={closeSearch}>
            <Icon name="close" size={23} color="#143253" />
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              showBackButton ? 'Go back' : 'Open menu'
            }
            style={styles.iconButton}
            onPress={showBackButton ? handleBack : handleMenu}>

            <Icon
              name={showBackButton ? 'arrow-back' : 'menu'}
              size={25}
              color="#143253"
            />

          </TouchableOpacity>

          <View style={styles.titleContainer}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>

            {!!subtitle && (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            )}
          </View>

          {showSearch && (
            <TouchableOpacity
              accessibilityLabel="Search"
              style={styles.iconButton}
              onPress={() => setIsSearching(true)}>

              <Icon name="search" size={25} color="#1559A1" />

            </TouchableOpacity>
          )}

          {!!rightIcon && (
            <TouchableOpacity
              accessibilityLabel={rightIcon}
              style={styles.iconButton}
              disabled={!onRightIconPress}
              onPress={onRightIconPress}>

              <Icon
                name={rightIcon}
                size={24}
                color="#1559A1"
              />

            </TouchableOpacity>
          )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#DCE5EF',
    elevation: 2,
  },

  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },

  titleContainer: {
    flex: 1,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },

  title: {
    fontSize: 19,
    fontWeight: '700',
    color: '#143253',
  },

  subtitle: {
    fontSize: 12,
    color: '#526E8C',
    marginTop: 2,
  },

  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D3E1F2',
    backgroundColor: '#F5F7FA',
    borderRadius: 8,
    paddingLeft: 12,
    minHeight: 44,
  },

  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#143253',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
});

export default ActionBar;